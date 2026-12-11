/* Rdzen aplikacji: logowanie, przelaczanie ekranow, rozmowa z serwerem
   i wysylanie kolejki offline.

   Ten plik jest UMOWA dla pozostalych: zaklada wspolny obiekt 'stan',
   rejestr EKRANY i komplet narzedzi (escHtml, komunikat, okno, potwierdz,
   API, sprobuj). Pliki ekranow nic wlasnego w tych sprawach nie robia.
   Instrukcja "jak dodac ekran" stoi na samym koncu pliku.                   */

const WERSJA_SKRYPTU = 'flotex-fc0d1eaa4bde';   // stempluje zbuduj.py

/* localStorage tylko przez te trzy funkcje.

   W Safari w trybie prywatnym sam DOSTĘP do localStorage rzuca wyjątkiem,
   a wyjątek na poziomie modułu ubija cały plik: nie powstaje ani 'stan',
   ani EKRANY, i telefon pokazuje biały ekran zamiast logowania. Gołe
   localStorage.getItem w definicji 'stan' było dokładnie taką miną.

   Każdy klucz dostaje przedrostek „gk-flota.” (D33). Wszystkie aplikacje GK
   na GitHub Pages — GK Flota, GK Trasy, Panel, Lider, UR, KJ — stoją pod
   JEDNYM źródłem https://milo252-gk.github.io, a localStorage jest wspólny dla
   całego źródła. Goły klucz 'token' nadpisywałaby każda z nich: zalogowanie
   w GK Trasy wylogowywałoby z floty i odwrotnie. Przedrostek dokładamy TUTAJ,
   w jednym miejscu, więc żaden nowy klucz nie może go ominąć.             */
const PRZEDROSTEK_PAMIECI = 'gk-flota.';

function pamietaj(klucz, wartosc) {
  try { localStorage.setItem(PRZEDROSTEK_PAMIECI + klucz, wartosc); return true; }
  catch (e) { return false; }
}
function przypomnijSobie(klucz) {
  try { return localStorage.getItem(PRZEDROSTEK_PAMIECI + klucz) || ''; } catch (e) { return ''; }
}
function zapomnijKlucz(klucz) {
  try { localStorage.removeItem(PRZEDROSTEK_PAMIECI + klucz); } catch (e) { /* nie ma czego kasować */ }
}

/* Jednorazowe przeniesienie kluczy sprzed przedrostka — bez tego aktualizacja
   wylogowałaby wszystkich kierowców naraz, a niewysłane zdjęcia czekałyby na
   logowanie, którego połowa z nich nie pamięta.

   Dokładnie RAZ (znacznik 'przeniesiono'): potem goły 'token' należy już do
   kogoś innego na tym samym źródle i GK Flota nie ma prawa go czytać ani
   kasować. Stary klucz zabieramy (kopia + usunięcie), żeby inna aplikacja GK
   przy własnym przenoszeniu nie wzięła tokenu floty za swój.
   Lista jest zamknięta: to WSZYSTKIE klucze, jakie stara wersja zapisywała.
   index.html czyta 'motyw' jeszcze przed tym skryptem i zna tę samą zasadę. */
const STARE_KLUCZE_PAMIECI = ['token', 'motyw', 'gk_powrot', 'powiadomienia'];

function przeniesStareKlucze() {
  try {
    if (localStorage.getItem(PRZEDROSTEK_PAMIECI + 'przeniesiono') !== '1') {
      for (const klucz of STARE_KLUCZE_PAMIECI) {
        const stara = localStorage.getItem(klucz);
        if (stara === null) continue;
        if (localStorage.getItem(PRZEDROSTEK_PAMIECI + klucz) === null) {
          localStorage.setItem(PRZEDROSTEK_PAMIECI + klucz, stara);
        }
        localStorage.removeItem(klucz);
      }
      localStorage.setItem(PRZEDROSTEK_PAMIECI + 'przeniesiono', '1');
    }
  } catch (e) { /* tryb prywatny — nie ma czego przenosić */ }
  // Po gołym 'motyw' -> 'gk-flota.motyw', bo ten drugi idzie dalej do 'gk.motyw'.
  przeniesMotywDoWspolnego();
}

/* Motyw jest JEDEN dla wszystkich aplikacji GK na wspólnym źródle github.io
   (klucz 'gk.motyw' — hub i GK Trasy robią to samo): kierowca, który wybrał
   ciemny w GK Trasy, nie ma dostać białej kartki po przejściu do „Moje auto”.
   Wartości jak dotąd: 'jasny' | 'ciemny', brak klucza = „jak w telefonie”
   (inna aplikacja może zapisać 'auto' — liczy się tak samo jak brak).

   Własny 'gk-flota.motyw' przechodzi do 'gk.motyw' RAZ (znacznik
   'motyw-wspolny') i tylko wtedy, gdy wspólnego jeszcze nie ma — wybór
   zrobiony już w innej aplikacji GK ma pierwszeństwo. Po przenosinach
   rozstrzyga wyłącznie 'gk.motyw': gdyby własny klucz był dalej zapasem,
   „jak w telefonie” wybrane w GK Trasy (usunięty 'gk.motyw') wskrzeszałoby
   tu stary wybór floty. Własny klucz zapisujemy dalej obok — czyta go
   starsza wersja aplikacji, która mogła zostać na GitHub Pages.
   Reguła odczytu ma bliźniaka w <head> index.html. Zmieniasz jedną — zmień obie. */
const KLUCZ_MOTYWU_GK = 'gk.motyw';

function przeniesMotywDoWspolnego() {
  try {
    if (localStorage.getItem(PRZEDROSTEK_PAMIECI + 'motyw-wspolny') === '1') return;
    const wlasny = localStorage.getItem(PRZEDROSTEK_PAMIECI + 'motyw');
    if (localStorage.getItem(KLUCZ_MOTYWU_GK) === null
        && (wlasny === 'jasny' || wlasny === 'ciemny')) {
      localStorage.setItem(KLUCZ_MOTYWU_GK, wlasny);
    }
    localStorage.setItem(PRZEDROSTEK_PAMIECI + 'motyw-wspolny', '1');
  } catch (e) { /* tryb prywatny — zostaje „jak w telefonie” */ }
}

/* '' | 'jasny' | 'ciemny' | cokolwiek zapisała inna aplikacja GK. */
function wybranyMotyw() {
  try {
    const wspolny = localStorage.getItem(KLUCZ_MOTYWU_GK);
    if (wspolny !== null) return wspolny;
    if (localStorage.getItem(PRZEDROSTEK_PAMIECI + 'motyw-wspolny') === '1') return '';
  } catch (e) { return ''; }
  return przypomnijSobie('motyw');
}

/* '' = „jak w telefonie” (oba klucze znikają). Zwraca false, gdy przeglądarka
   nie pozwala zapisać — Motyw.ustaw mówi to wtedy człowiekowi. */
function zapamietajMotyw(wybor) {
  try {
    if (wybor) {
      localStorage.setItem(KLUCZ_MOTYWU_GK, wybor);
      localStorage.setItem(PRZEDROSTEK_PAMIECI + 'motyw', wybor);
    } else {
      localStorage.removeItem(KLUCZ_MOTYWU_GK);
      localStorage.removeItem(PRZEDROSTEK_PAMIECI + 'motyw');
    }
    return true;
  } catch (e) { return false; }
}
przeniesStareKlucze();

const stan = {
  token: przypomnijSobie('token'),
  uz: null,                 // profil z /api/logowanie albo /api/ja
  ekran: '',                // nazwa ekranu, ktory wlasnie stoi na widoku
  ustawienia: {},           // odpowiedz /api/ustawienia — progi, punkty, ujecia
  pojazdy: [],              // kartoteka floty (kierowca dostaje tylko swoja czesc)
  kierowcy: [],             // wykaz kierowcow; kierowca dostaje pusta liste
  instrukcje: [],           // instrukcja awaryjna — trzymana takze bez zasiegu
  online: navigator.onLine,
  wKolejce: 0,              // moje zapisy czekajace w telefonie
  zdjecWKolejce: 0,         // ile zdjec leży w tych zapisach (etap 3 — pasek mówi też o zdjęciach)
  obceWKolejce: 0,          // zapisy poprzedniej osoby z tego telefonu
  odrzucone: 0,             // zapisy, ktorych serwer nie przyjal
  bezPamieci: false,        // IndexedDB nie odpowiada — tryb offline nie dziala
  bezSerwera: false,        // siec jest, a program w biurze nie odpowiada (pasek polaczenia)
  synchronizuje: false,
  trybOffline: null,        // D78: {login, id, do} — zalogowano hasłem bez sieci (bez tokenu)
  // D43: konta z Panelu (z /api/zyje; zapamietane na start bez sieci). Od 2026-11-26 tylko informacja — pole i tak „Hasło”.
  trybD43: przypomnijSobie('d43') === '1',
};

const EKRANY = {};          // wypelniaja go pojazdy.js, przeglady.js, kierowca.js,
                            // ustawienia.js i konta.js
const MAKS_PROB = 5;        // po tylu nieudanych probach zapis ladzie wsrod odrzuconych

/* ------------------------------------------------------------- drobiazgi */

/* Ikona liniowa (gk-ikony.js, STYL-GK §8) przed napisem przycisku — zamiast emoji. */
function ikonka(nazwa, rozmiar) {
  return '<span class="ik">' + GKIkony.html(nazwa, rozmiar || 16) + '</span>';
}

function escHtml(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Komunikaty przeglądarki są po angielsku, a widzi je kierowca na placu.
   „Failed to fetch" nie mówi mu nic; „Brak zasięgu — zapisałem w telefonie"
   mówi wszystko. Tłumaczymy w JEDNYM miejscu, bo wyciekały z pięciu różnych. */
function poLudzku(e) {
  if (!e) return 'Nie udało się wykonać operacji. Spróbuj jeszcze raz.';
  const nazwa = String(e.name || '');
  const tekst = String(e.message || '');
  if (nazwa === 'QuotaExceededError' || /quota|storage|full disk|exceeded its quota/i.test(tekst)) {
    return 'Brak miejsca w pamięci telefonu. Zwolnij miejsce — zdjęcia czekające '
      + 'na wysłanie zostają nietknięte.';
  }
  if (nazwa === 'AbortError' || /abort/i.test(tekst)) {
    return 'Przerwane w połowie. Spróbuj jeszcze raz.';
  }
  if (/failed to fetch|load failed|networkerror|network connection was lost|could not be found/i
      .test(tekst)) {
    return 'Brak połączenia z programem. Sprawdź zasięg — zapisy poczekają na tym urządzeniu '
      + 'i wyślą się same.';
  }
  if (/unexpected token|json parse|json\.parse|not valid json/i.test(tekst)) {
    return 'Serwer odpowiedział czymś, czego program nie rozumie. Sprawdź adres '
      + 'albo spróbuj za chwilę.';
  }
  if (/indexeddb|object stores|database|transaction/i.test(tekst)) {
    return `Pamięć ${slowoUrzadzenia('dopelniacz')} nie odpowiada. Zamknij i otwórz aplikację jeszcze raz.`;
  }
  if (/insecure/i.test(tekst)) {
    return 'Przeglądarka w trybie prywatnym nie pozwala nic zapisać. Otwórz aplikację '
      + 'w zwykłym oknie.';
  }
  // Komunikaty z naszego serwera są już po polsku — te przepuszczamy bez zmian.
  return tekst || 'Nie udało się wykonać operacji. Spróbuj jeszcze raz.';
}

/* Wybór motywu: jasny, ciemny albo „jak w telefonie”.

   Trzyma się TEGO URZĄDZENIA, a nie konta, i to jest celowe. Ekran logowania
   rysuje się, zanim serwer zdąży powiedzieć, kto się loguje; telefon w busie
   bywa wspólny; a kierowca w słońcu na placu i biuro po zmroku chcą czego
   innego na tym samym koncie. Z tego samego powodu wyloguj() NIE kasuje tego
   klucza — inaczej każde wylogowanie oślepiałoby następną osobę.

   Reguła „który motyw” istnieje w programie DWA razy: tutaj i w skrypcie
   w <head> index.html, bo tamten musi wykonać się jeszcze przed arkuszem.
   Wolno je zmieniać wyłącznie razem. Testu, który by je porównywał, nie ma
   (testy programu nie mają silnika JavaScriptu) — pilnuje tego tylko ten
   komentarz i jego bliźniak w index.html.                                   */
const Motyw = {
  policz(wybor, systemCiemny) {
    return (wybor === 'ciemny' || (wybor !== 'jasny' && systemCiemny)) ? 'ciemny' : 'jasny';
  },
  /* Zawsze przez window. — gołe matchMedia rzuca ReferenceError tam, gdzie go
     nie ma, a że siedzi w try/catch, opcja „jak w telefonie” po prostu nigdy
     by nie zadziałała i nic by tego nie zgłosiło. */
  systemCiemny() {
    try {
      return !!(window.matchMedia
        && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) { return false; }
  },
  /* 'jasny' | 'ciemny' | 'auto'. Brak klucza znaczy „jak w telefonie” — nie
     zapisujemy tam 'auto', żeby dało się odróżnić wybór od nigdy niewybrania. */
  odczytaj() {
    const w = wybranyMotyw();
    return (w === 'jasny' || w === 'ciemny') ? w : 'auto';
  },
  zastosuj() {
    const wybor = this.odczytaj();
    let motyw = this.policz(wybor === 'auto' ? '' : wybor, this.systemCiemny());
    // Personalizacja (10.12.2026 wieczór): tryb z okna „Personalizacja” (bez wyboru — „gk.motyw” tego urządzenia, jak dotąd).
    const wym = Personalizacja.wymuszony();
    if (wym) motyw = wym.baza;
    const korzen = document.documentElement;
    korzen.setAttribute('data-motyw', motyw);
    korzen.style.colorScheme = motyw === 'ciemny' ? 'dark' : 'light';
    const pasek = document.querySelector('meta[name=theme-color]');
    if (pasek) pasek.setAttribute('content', wym && wym.pasek ? wym.pasek : (motyw === 'ciemny' ? '#191817' : '#4E4E4E'));
    return motyw;
  },
  /* Mówi wprost, gdy zapis się nie udał. Cicha porażka daje motyw wracający
     po każdym odświeżeniu i nikt nie wie dlaczego. */
  ustaw(wybor) {
    const udalo = zapamietajMotyw((wybor === 'jasny' || wybor === 'ciemny') ? wybor : '');
    if (!udalo) {
      komunikat('Nie mogę zapamiętać wyboru w tej przeglądarce — wróci po odświeżeniu', 'blad');
    }
    return this.zastosuj();
  },
};

/* ------------------------------------------- Personalizacja (decyzja właściciela 10.12.2026 wieczór)

   „W miejscu Konta zrób Personalizację” — przycisk w nagłówku otwiera okno „Personalizacja”: karty „Motywy firmowe”
   (GK Factory — domyślny, Strefa Płyt, Firma Grześkowiak (SP), Firma Grześkowiak (GK)), pod nimi Jak w systemie / Jasny /
   Ciemny i wielkość tekstu. Na telefonie i komputerze to samo, każda rola (kierowca też). Motyw zmienia TYLKO barwy — logo
   w aplikacji zawsze GK Factory (miniatura logo firmy jest tylko na karcie wyboru). LISTY I BARWY NIE STOJĄ TU: wspólny plik
   rodziny GK gk-motywy.js (window.GKMotywy) i gk-motywy.css — kopie 1:1 z huba (wspolne/klient, pilnuje .github/spojnosc.py).
   Tu tylko zapis i atrybuty <html>: data-gk-motyw (motyw inny niż GK Factory), data-motyw, data-tekst.
   Zapis NA KONCIE (GET/POST /api/personalizacja, każdy tylko swój wiersz — te same kody co GK Trasy i hub). Kopia w urządzeniu
   pod NOWYM kluczem „gk-flota.personalizacja”: z niej rysuje się pierwszy obraz (skrypt w <head> index.html) i z niej
   pracujemy bez sieci; zmiana bez połączenia czeka (`doWyslania`) i idzie po powrocie sieci albo przy następnym wejściu.
   WYGLĄD OSOBY A WYGLĄD URZĄDZENIA (koordynator 11.12, jak hala 6d18f247): wybór z konta NIE pisze wspólnego „gk.motyw” —
   to tryb URZĄDZENIA (tylko do odczytu tutaj; dawniej D33 zapisywaliśmy go i tryb osoby A przechodził na osobę B i na inne
   aplikacje GK na tym urządzeniu). Wygląd urządzenia (GK Factory, tryb z „gk.motyw”, zwykły tekst) obowiązuje bez zapisu
   wyglądu, na ekranie logowania, po wylogowaniu i u innej osoby niż ta z kopii (kopia ma `uz` = id osoby). Kopia zostaje
   w urządzeniu do powrotu tej osoby; spóźniona odpowiedź serwera po wylogowaniu niczego nie przywraca (pobierz/wyslij
   sprawdzają, czy zalogowana jest nadal ta sama osoba). bezKonta() / zKontem() — jak motyw.js hali. */
const MOTYWY_GK = window.GKMotywy || {
  // Bez gk-motywy.js (nie powinno się zdarzyć — jest w paczce i w sw.js): sam dzisiejszy wygląd.
  MOTYWY: [{ kod: 'gk', nazwa: 'GK Factory', stan: 'aktualny', logo: 'logo-gkf.png', plytka: '#FFFFFF',
    pasek: { jasny: '#4E4E4E', ciemny: '#191817' } }],
  TRYBY: [['system', 'Jak w systemie'], ['jasny', 'Jasny'], ['ciemny', 'Ciemny']],
  TEKSTY: [['zwykly', 'Zwykły']],
  DOMYSLNY: 'gk',
  motyw(kod) { return this.MOTYWY.find(m => m.kod === kod) || null; },
  pasek(kod, ciemny) { const m = this.motyw(kod) || this.MOTYWY[0]; return ciemny ? m.pasek.ciemny : m.pasek.jasny; },
};
const Personalizacja = {
  KLUCZ: 'personalizacja',
  /* Kopia z urządzenia: { uz, motyw, tryb, tekst, doWyslania }. Zepsuty zapis = brak. */
  czytaj() {
    try {
      const p = JSON.parse(przypomnijSobie(this.KLUCZ) || 'null');
      return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
    } catch (e) { return null; }
  },
  /* Tryb urządzenia („gk.motyw”: auto → system) — gdy osoba nic nie wybrała. */
  trybUrzadzenia() {
    const w = Motyw.odczytaj();
    return w === 'jasny' || w === 'ciemny' ? w : 'system';
  },
  /* Bieżące wartości: nieznany motyw → domyślny (GK Factory). */
  obecne() {
    const p = this.czytaj() || {};
    const jest = (lista, k) => lista.some(x => x[0] === k);
    return {
      motyw: MOTYWY_GK.motyw(p.motyw) ? p.motyw : MOTYWY_GK.DOMYSLNY,
      tryb: jest(MOTYWY_GK.TRYBY, p.tryb) ? p.tryb : this.trybUrzadzenia(),
      tekst: jest(MOTYWY_GK.TEKSTY, p.tekst) ? p.tekst : 'zwykly',
    };
  },
  /* Czy pokazywać zapisany wygląd osoby. Na starcie tak (pierwszy obraz zalogowanej osoby bez mignięcia); ekran logowania
     i wylogowanie wyłączają (bezKonta), wejście osoby włącza (zKontem w pobierz). */
  zKonta: true,
  bezKonta() { if (this.zKonta) { this.zKonta = false; this.zastosuj(); } },
  zKontem() { if (!this.zKonta) { this.zKonta = true; this.zastosuj(); } },
  /* Ustalone personalizacją: { motyw, firmowy, baza, pasek, tekst } albo null (wygląd urządzenia: GK Factory, „gk.motyw”). */
  wymuszony() {
    try {
      if (!this.zKonta) return null;
      const p = this.czytaj();
      if (!p) return null;
      if (stan.uz && p.uz !== stan.uz.id) return null;      // kopia innej osoby — nie jej wygląd
      const o = this.obecne();
      const baza = o.tryb === 'jasny' || o.tryb === 'ciemny' ? o.tryb : (Motyw.systemCiemny() ? 'ciemny' : 'jasny');
      return { motyw: o.motyw, firmowy: o.motyw !== MOTYWY_GK.DOMYSLNY, baza, tekst: o.tekst,
               pasek: MOTYWY_GK.pasek(o.motyw, baza === 'ciemny') };
    } catch (e) { return null; }
  },
  zastosuj() {
    const korzen = document.documentElement;
    const w = this.wymuszony();
    if (w && w.firmowy) korzen.setAttribute('data-gk-motyw', w.motyw); else korzen.removeAttribute('data-gk-motyw');
    if (w && w.tekst !== 'zwykly') korzen.setAttribute('data-tekst', w.tekst); else korzen.removeAttribute('data-tekst');
    return Motyw.zastosuj();
  },
  /* Zmiana z okna „Personalizacja”. Zapis od razu w urządzeniu (obraz się zmienia), potem na koncie; bez połączenia — czeka. */
  ustaw(zmiana, bezZapisuNaKoncie) {
    const p = Object.assign({}, this.obecne(), this.czytaj() || {}, zmiana || {});
    if (stan.uz) p.uz = stan.uz.id;
    if (!bezZapisuNaKoncie && stan.uz) p.doWyslania = true;
    pamietaj(this.KLUCZ, JSON.stringify(p));
    // „gk.motyw” (tryb urządzenia) NIE zmienia się — patrz opis wyżej (koordynator 11.12, jak hala).
    this.zastosuj();
    if (!bezZapisuNaKoncie && stan.uz) this.wyslij();
  },
  /* Na konto idzie komplet — inne urządzenie odtworzy to samo. Zapisy jeden po drugim (kilka szybkich kliknięć nie może dojść
     do serwera w odwrotnej kolejności i zostawić na koncie wcześniejszego wyboru); każdy wysyła stan z chwili wysłania. */
  wyslij() {
    this._kolejka = (this._kolejka || Promise.resolve()).then(() => this._wyslijTeraz());
    return this._kolejka;
  },
  async _wyslijTeraz() {
    const kto = stan.uz ? stan.uz.id : null;
    const kopia = this.czytaj();
    if (kto == null || !kopia || kopia.uz !== kto) return false;      // nikt / inna osoba — nie wysyłamy cudzego wyglądu
    const o = this.obecne();
    try {
      await API.post('/api/personalizacja', { motyw: o.motyw, tryb: o.tryb, tekst: o.tekst });
      const p = this.czytaj() || {};
      if (p.uz === kto) { delete p.doWyslania; pamietaj(this.KLUCZ, JSON.stringify(p)); }
      return true;
    } catch (e) {
      // Recenzja 11.12: obietnica „po powrocie połączenia” ma być prawdziwa — zapis ponawia się sam przy zdarzeniu „online”
      // (i tak czy inaczej przy następnym otwarciu aplikacji, pobierz()). Dymek raz na brak połączenia, nie przy każdym kliknięciu.
      if (!this._czekaNaSiec) {
        this._czekaNaSiec = true;
        komunikat(`Wygląd zapisany w ${slowoUrzadzenia('miejscownik')} — na koncie zapisze się, gdy wróci połączenie `
          + '(najpóźniej przy następnym otwarciu aplikacji)', '');
        window.addEventListener('online', () => {
          this._czekaNaSiec = false;
          const p = this.czytaj();
          if (stan.uz && p && p.uz === stan.uz.id && p.doWyslania) this.wyslij();
        }, { once: true });
      }
      return false;
    }
  },
  /* Po zalogowaniu: ustawienia z konta. Zmiana zrobiona bez połączenia (doWyslania tej samej osoby) wygrywa i idzie na konto.
     Bez połączenia — kopia z urządzenia, ale tylko tej osoby (wspólny telefon w busie); konto bez zapisu — nic nie wymuszamy
     (GK Factory, tryb z „gk.motyw”), nie wybór poprzedniej osoby. */
  async pobierz() {
    if (!stan.uz) { this.bezKonta(); return; }
    const kto = stan.uz.id;
    const p = this.czytaj();
    const moja = p && p.uz === kto;
    this.zKonta = true;
    this._odczyt = Date.now();
    if (moja && p.doWyslania) { this.zastosuj(); await this.wyslij(); return; }
    this.zastosuj();
    try {
      const w = await API.get('/api/personalizacja');
      // Spóźniona odpowiedź: w międzyczasie wylogowanie albo inna osoba — nic nie zapisujemy i nie rysujemy.
      if (!stan.uz || stan.uz.id !== kto) return;
      // Osoba zdążyła zmienić wygląd, zanim przyszła odpowiedź (recenzja 11.12) — jej wybór jest nowszy niż konto: nie cofamy go
      // (i tak właśnie idzie na konto przez wyslij()).
      const teraz = this.czytaj();
      if (teraz && teraz.uz === stan.uz.id && teraz.doWyslania) { this.zastosuj(); return; }
      const z = (w && w.personalizacja) || {};
      if (w && w.zapisana) pamietaj(this.KLUCZ, JSON.stringify(Object.assign({ uz: stan.uz.id }, z)));
      else if (!moja) zapomnijKlucz(this.KLUCZ);
    } catch (e) {
      if (!stan.uz || stan.uz.id !== kto) return;
      if (!moja) zapomnijKlucz(this.KLUCZ);
    }
    this.zastosuj();
  },
  /* 11.12.2026: jeden wybór wyglądu na koncie we wszystkich aplikacjach GK (przez hub) — zmiana zrobiona w innej aplikacji
     przychodzi po powrocie do karty, najwyżej raz na 30 s. Rysujemy tylko, gdy coś się zmieniło (bez mignięcia). */
  ODSWIEZ_CO_MS: 30000,
  async odswiez() {
    if (!stan.uz || !this.zKonta || Date.now() - (this._odczyt || 0) < this.ODSWIEZ_CO_MS) return;
    this._odczyt = Date.now();
    const kto = stan.uz.id;
    const p = this.czytaj();
    if (p && p.uz === kto && p.doWyslania) { await this.wyslij(); return; }
    let w;
    try { w = await API.get('/api/personalizacja'); } catch (e) { return; }
    if (!stan.uz || stan.uz.id !== kto || !w || !w.zapisana) return;
    const teraz = this.czytaj();
    if (teraz && teraz.uz === kto && teraz.doWyslania) return;          // osoba zmieniła wygląd w międzyczasie
    const z = w.personalizacja || {};
    const stare = teraz && teraz.uz === kto ? [teraz.motyw, teraz.tryb, teraz.tekst] : null;
    if (JSON.stringify(stare) === JSON.stringify([z.motyw, z.tryb, z.tekst])) return;
    pamietaj(this.KLUCZ, JSON.stringify(Object.assign({ uz: kto }, z)));
    this.zastosuj();
  },
};

/* Dymek — jeden wzór wszystkich aplikacji GK (2026-10-16, jak hala.css → .komunikat):
   '' informacja (grafit) · 'ok' zielony · 'uwaga' żółty · 'blad' czerwony. 4 s, błąd 7 s:
   błąd czyta się na placu, a nie przy biurku (do 2026-10-16 2,8 s i 5,2 s — inaczej
   niż w pozostałych aplikacjach GK). Te same czasy w GK Trasy. */
const CZAS_KOMUNIKATU_MS = 4000;
const CZAS_BLEDU_MS = 7000;
function komunikat(tresc, rodzaj) {
  const pole = document.getElementById('komunikaty');
  if (!pole) return;
  const e = document.createElement('div');
  e.className = 'komunikat ' + (rodzaj || '');
  e.textContent = tresc;                  // textContent — w dymek nie da się wstrzyknąć HTML
  pole.appendChild(e);
  const schowaj = () => { e.style.opacity = '0'; setTimeout(() => e.remove(), 250); };
  e.onclick = schowaj;                    // STYL-GK §1: dotknięcie dymku zamyka go
  setTimeout(schowaj, rodzaj === 'blad' ? CZAS_BLEDU_MS : CZAS_KOMUNIKATU_MS);
}

/* ---------------------------------------------- dźwięki (GKDzwieki, 2026-10-16)
   Jeden zestaw dźwięków wszystkich aplikacji GK — web/gk-dzwieki.js to kopia 1:1
   pliku huba (Produkcja/GK Panel Kierownika/wspolne/klient/gk-dzwieki.js), pilnuje
   .github/spojnosc.py; nie poprawiać tutaj. Miękkie dzwonki zamiast „8-bitowych”
   piknięć (właściciel 2026-10-16). Przełącznik w Moim koncie → Powiadomienia
   dotyczy TEGO urządzenia (klucz 'dzwiek': '0' = wyłączony, brak = włączony, jak
   domyślnie w hali). Brak pliku (stara kopia w pamięci) = cisza, nie błąd. */
const Dzwiek = {
  wlaczony() { return przypomnijSobie('dzwiek') !== '0'; },
  ustaw(wlacz) { if (wlacz) zapomnijKlucz('dzwiek'); else pamietaj('dzwiek', '0'); },
  zagraj(rodzaj) {
    try { return !!(window.GKDzwieki && window.GKDzwieki.zagraj(rodzaj)); } catch (e) { return false; }
  },
};
if (window.GKDzwieki) window.GKDzwieki.wlaczony(() => Dzwiek.wlaczony());

/* Reakcje (STYL-GK §6b): pamięć „raz na zdarzenie” na NOWYM kluczu gk-flota.reakcje (przedrostek dokłada pamietaj),
   obiekt { _od, <id osoby>: { widziane: [...] } }. Zdarzenia i reguły: kierowca.js → reakcjaPrzegladu. */
if (window.HalaReakcje) window.HalaReakcje.ustawPamiec({
  czytaj() { try { return JSON.parse(przypomnijSobie('reakcje') || '{}') || {}; } catch (e) { return {}; } },
  zapisz(o) { pamietaj('reakcje', JSON.stringify(o)); },
});

/* R-5 (decyzja właściciela 2026-12-07): paska „Dźwięk wyłączony — Włącz” już nie ma — stan dźwięku mówi dzwonek #btn-dzwonek
   w nagłówku (jak GK Trasy, Panel i aplikacje hali): dzwoniący (`dzwonek-dzwoni`) = dźwięk włączony i przeglądarka go wpuszcza;
   zwykły (`alerty`) = wyłączony w Moim koncie albo przeglądarka czeka na pierwsze dotknięcie (wtedy sam zmienia się na dzwoniący).
   Klik przełącza to, co widać — ten sam klucz 'dzwiek' co przełącznik w Moim koncie. Nazwa funkcji została (wołają ją inne miejsca). */
let zegarDzwonka = 0;
function odswiezBanerDzwieku() {
  const b = document.getElementById('btn-dzwonek');
  if (!b) return;
  if (!b.onclick) {
    // Decyzja właściciela 10.12.2026 (jak GK Trasy i hala): dzwonek „Powiadomienia” otwiera okno — u góry lista, na dole
    // ustawienia (powiadomienia, przy zamkniętej aplikacji, dźwięki). Przełącznik dźwięku jest w tym oknie (#btn-dzwiek).
    // Samo kliknięcie i tak odblokowuje dźwięk w przeglądarce (gk-dzwieki.js), więc ikona zmienia się chwilę później.
    b.onclick = () => {
      if (!stan.uz) return;
      try { window.GKDzwieki && window.GKDzwieki.odblokuj(); } catch (e) { /* bez dźwięku w tej przeglądarce */ }
      oknoPowiadomien();
      setTimeout(odswiezBanerDzwieku, 200);
    };
    for (const zd of ['pointerup', 'keyup']) document.addEventListener(zd, () => setTimeout(odswiezBanerDzwieku, 200), { passive: true });
    if (!zegarDzwonka) zegarDzwonka = setInterval(odswiezBanerDzwieku, 2000);
  }
  odswiezDopisekDzwieku();               // D6: zdanie w Moim koncie znika razem z „czeka” dzwonka
  const g = window.GKDzwieki;
  const powod = !Dzwiek.wlaczony() ? 'wylaczony' : (g && typeof g.gotowy === 'function' && !g.gotowy() ? 'czeka' : '');
  const stanD = powod ? 'cicho' : 'dzwoni';
  if (b.dataset.powod === powod && b.dataset.stan === stanD) return;
  // 10.12.2026: przycisk ma podpis „Powiadomienia” — zmienia się tylko ikona (.ik-dzwonka), nie cały przycisk.
  const ik = b.querySelector('.ik-dzwonka') || b;
  if (b.dataset.stan !== stanD) ik.innerHTML = ikonka(stanD === 'dzwoni' ? 'dzwonek-dzwoni' : 'alerty', 22);
  b.dataset.stan = stanD;
  b.dataset.powod = powod;
  const dotyk = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  b.title = stanD === 'dzwoni' ? 'Powiadomienia — dźwięk włączony'
    : (powod === 'czeka' ? `Powiadomienia — dźwięk jeszcze nie działa (ruszy po pierwszym ${dotyk ? 'dotknięciu' : 'kliknięciu'})`
      : 'Powiadomienia — dźwięk wyłączony');
  b.setAttribute('aria-label', b.title);
  b.removeAttribute('aria-pressed');
}

/* LICZNIK, nie flaga. Wysyłka zdjęć i odświeżenie listy potrafią chodzić
   równolegle; przy fladze ta, która skończy pierwsza, gasi kółko drugiej
   i kierowca myśli, że program stanął.                                      */
let licznikZajetosci = 0;
function zajety(wlacz) {
  licznikZajetosci = Math.max(0, licznikZajetosci + (wlacz ? 1 : -1));
  const kolo = document.getElementById('zajetosc');
  if (kolo) kolo.classList.toggle('ukryty', licznikZajetosci === 0);
}

/* „1 pojazd", „2 pojazdy", „5 pojazdów" — to jest polski program, a „5 pojazd"
   w komunikacie wygląda jak awaria i podważa zaufanie do reszty liczb.
   ŻADEN komunikat z liczbą tego nie omija.                                  */
function odmiana(ile, jeden, dwa, piec) {
  const n = Math.abs(ile);
  if (n === 1) return jeden;
  const ostatnia = n % 10, dwieOstatnie = n % 100;
  if (ostatnia >= 2 && ostatnia <= 4 && (dwieOstatnie < 12 || dwieOstatnie > 14)) return dwa;
  return piec;
}

/* ISO w danych, polski format na ekranie. */
/* Dzień według zegara telefonu, nie UTC: toISOString() między północą a 2:00
   (czas letni) podawał wczorajszą datę i „Kiedy załatwione” cofało się o dzień. */
function dzisiaj() { return czasTeraz().slice(0, 10); }
function godzinaTeraz() { return new Date().toTimeString().slice(0, 5); }
function czasTeraz() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0') + ' ' + d.toTimeString().slice(0, 8);
}
/* „2026-10” → „październik 2026” (STYL-GK, punkt 6: miesiące słownie). */
const MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec',
  'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
function miesiacSlownie(okres) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(okres || ''));
  if (!m || +m[2] < 1 || +m[2] > 12) return String(okres || '');
  return `${MIESIACE[+m[2] - 1]} ${m[1]}`;
}

/* Kody z bazy są bez polskich znaków (zgloszona, powazna, trasex) — na ekran
   idą słowa. Kod spoza listy pokazujemy jak jest, z „_” zamienionym na spację. */
const OPIS_USTERKI = { zgloszona: 'zgłoszona', w_naprawie: 'w naprawie', zamknieta: 'zamknięta' };
const OPIS_WAGI = { drobna: 'drobna', powazna: 'poważna', unieruchamiajaca: 'unieruchamiająca' };
const OPIS_ZRODLA = { telefon: 'telefon', biuro: 'biuro', przeglad: 'przegląd', trasex: 'Panel Zarządczy SP' };
function opisKodu(mapa, kod) {
  return mapa[kod] || String(kod == null ? '' : kod).replace(/_/g, ' ');
}
/* B2 (decyzja 8.12): chipy i pierwsze pozycje filtrów z wielkiej litery („Wszystkie”, „Do zatwierdzenia”),
   jak w GK Trasy i Panelu; plakietki na wierszach zostają małą literą (te same słowa z OPIS_*). */
function zWielkiej(tekst) {
  const s = String(tekst == null ? '' : tekst);
  return s ? s.charAt(0).toLocaleUpperCase('pl') + s.slice(1) : s;
}

function polskaData(iso) {
  if (!iso) return '';
  const [r, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}.${m}.${r}`;
}
function samaGodzina(czas) { return czas ? String(czas).slice(11, 16) : ''; }
/* Chwila zapisana w telefonie jako ISO w UTC („…T22:15:00.000Z”) → „13.10.2026 00:15”
   w czasie lokalnym. Ucięty tekst ISO pokazywał godzinę o dwie za wcześnie. */
function czasLokalny(iso) {
  const d = new Date(iso || '');
  if (isNaN(d.getTime())) return String(iso || '');
  const dwie = n => String(n).padStart(2, '0');
  return `${dwie(d.getDate())}.${dwie(d.getMonth() + 1)}.${d.getFullYear()} `
    + `${dwie(d.getHours())}:${dwie(d.getMinutes())}`;
}

/* Przebieg zawsze z odstępami: „128 400 km". Sześć cyfr ciągiem czyta się
   na placu źle i to właśnie tam ktoś myli 128400 z 12840.                   */
function kilometry(km) {
  return km == null || km === '' ? '' : Number(km).toLocaleString('pl') + ' km';
}

/* ---------------------------------------------------------------- okienko */

/* Okno ze zdjęciem albo podpisem nie znika od dotknięcia obok bez pytania.
   Zdjęcia robione aparatem w aplikacji NIE trafiają do galerii telefonu, więc
   ich utrata oznacza powrót na plac i komplet ujęć od nowa. Sam tekst (także
   wartości wpisane z góry, jak „Przegląd co ile miesięcy”) pytania nie
   wywołuje — kilka słów wpisze się drugi raz, a pytanie przy każdym oknie
   uczyło odpowiadać „tak” bez czytania (decyzja właściciela, 2026-10-12).  */
function oknoMaTresc() {
  const pole = document.getElementById('okno-tresc');
  const tlo = document.getElementById('okno-tlo');
  if (!pole || !tlo || tlo.classList.contains('ukryty')) return false;
  return poleMaZdjecieLubPodpis(pole);
}

function poleMaZdjecieLubPodpis(pole) {
  return !!pole && !!pole.querySelector('.miniatura, .pole-podpisu.zapelnione');
}

/* Druga linijka pytania. „Telefon” tylko na telefonie (STYL-GK §6) — ten sam
   próg co menu i „Jak w systemie” (komputer od 821 px).                     */
function opisPorzuceniaOkna() {
  const naKomputerze = typeof window.matchMedia === 'function'
    && window.matchMedia('(min-width:821px)').matches;
  return naKomputerze ? 'Zdjęcia z tego okna przepadną.'
    : 'Zdjęcia z tego okna przepadną — nie ma ich w galerii telefonu.';
}

/* Czy w tym kawałku strony ktoś coś zaczął: zdjęcie, podpis, wybrany chip
   albo wpisany tekst. Pola filtrów list (.pasek-narzedzi) się nie liczą —
   wpisana w wyszukiwarkę rejestracja to nie praca, którą można stracić. */
function poleMaTresc(pole) {
  if (!pole) return false;
  if (pole.querySelector('.miniatura')) return true;
  if (pole.querySelector('.pole-podpisu.zapelnione')) return true;
  if (pole.querySelector('.chip.wybrany')) return true;
  return [...pole.querySelectorAll('input, textarea')].some(p =>
    p.type !== 'file' && p.type !== 'checkbox' && p.type !== 'date'
    && p.type !== 'radio' && p.type !== 'search' && !p.closest('.pasek-narzedzi')
    && (p.value || '').trim() && !p.dataset.wstepne);
}

/* Krzyżyk, dotknięcie tła i Escape chowają okno, ale szkic formularza ZOSTAJE (D11 z recenzji 25.11: przypadkowe
   dotknięcie obok gubiło wpisany opis). Następne otwarcie tego samego formularza zapyta „Przywrócić niezapisane?”.
   Szkic kasuje dopiero zapis albo „Anuluj” (zamknijOkno). */
async function zamknijZPytaniem() {
  if (oknoMaTresc() && !await potwierdz('Porzucić to, co wpisane?', opisPorzuceniaOkna())) return;
  szkicOkna = '';
  zamknijOkno();
}

/* Klasy przycisków stopki: brak / 'glowny' / 'niszczacy'.
   Kolejność: akcje dodatkowe -> Anuluj -> Zapisz ('glowny' zawsze ostatni),
   bo kciuk na telefonie ląduje przy prawej krawędzi.                        */
/* konto: true — okno „Moje konto” w wyglądzie okna konta aplikacji hali (style.css → .okno-konta). */
/* szkic: nazwa szkicu formularza (np. 'termin-12') — niezapisany formularz wraca po odświeżeniu strony (Szkice niżej). */
function okno({ tytul, tresc, przyciski, poOtwarciu, szerokie, konto, szkic }) {
  const tlo = document.getElementById('okno-tlo');
  tlo.classList.toggle('okno-konta', !!konto);
  document.getElementById('okno-tytul').textContent = tytul || '';
  const poleTresci = document.getElementById('okno-tresc');
  poleTresci.innerHTML = tresc || '';
  const stopka = document.getElementById('okno-stopka');
  stopka.innerHTML = '';
  (przyciski || []).forEach(p => {
    const b = document.createElement('button');
    if (p.ikona) b.innerHTML = ikonka(p.ikona) + escHtml(p.napis); else b.textContent = p.napis;
    b.className = p.klasa || '';
    b.onclick = () => p.klik(zamknijOkno);      // akcja sama decyduje, czy zamknąć
    stopka.appendChild(b);
  });
  document.getElementById('okno').style.maxWidth = szerokie ? '860px' : '';
  tlo.classList.remove('ukryty');
  oznaczOtwarteOkno();
  poleTresci.scrollTop = 0;
  szkicOkna = szkic || '';
  Szkice.odepnij(poleTresci);                  // nowe okno: słuchacz szkicu poprzedniego formularza schodzi
  if (poOtwarciu) poOtwarciu(poleTresci);
  // Szkic przypinamy PO poOtwarciu: ono ustawia wartości wyjściowe (auto, rodzaj), od których szkic się różni.
  if (szkic) Szkice.przypnij(poleTresci, szkic).catch(() => { /* bez szkicu formularz działa jak dotąd */ });
  return zamknijOkno;
}

let szkicOkna = '';
function zamknijOkno() {
  if (szkicOkna) { Szkice.usun(szkicOkna); szkicOkna = ''; }
  document.getElementById('okno-tlo').classList.add('ukryty');
  oznaczOtwarteOkno();
}

/* ----------------------------------------------------- szkice formularzy (D10, jak w GK Trasy)

   Niezapisany formularz (okno albo ekran) leży w pamięci przeglądarki tego urządzenia pod NOWYM kluczem
   „gk-flota.szkic.<id osoby>.<nazwa>” (przedrostek dokłada pamietaj(); istniejących kluczy i kolejki nie ruszamy).
   Po odświeżeniu strony, aktualizacji programu albo przypadkowym zamknięciu okna następne otwarcie tego samego
   formularza pyta „Przywrócić niezapisane?”. Szkic kasuje zapis, „Anuluj” i „Odrzuć”; ważny jest dobę. Pola haseł,
   PIN-ów, tokenów, kluczy i plików nigdy do szkicu nie trafiają (zdjęcia przeglądu mają własny brudnopis, zdjecia.js).
   Biuro — tylko przy włączonych „Zapisach bez połączenia” (Moje konto), jak w Trasach; kierowca — zawsze (jego
   zapisy i tak czekają w telefonie). Id osoby w kluczu: na wspólnym telefonie nikt nie zobaczy cudzego szkicu.   */
const Szkice = (() => {
  const WAZNOSC_MS = 24 * 60 * 60 * 1000;
  const TAJNE = /(^|[-_])(pin|haslo|hasło|token|sekret|klucz)([-_]|$)|password/i;
  const klucz = nazwa => 'szkic.' + (stan.uz ? stan.uz.id : 0) + '.' + nazwa;
  function wlaczone() {
    if (!stan.uz) return false;
    return typeof jestBiuro === 'function' && jestBiuro() ? kolejkowanieBiuraWlaczone() : true;
  }
  function usun(nazwa) { zapomnijKlucz(klucz(nazwa)); }
  function czytaj(nazwa) {
    let s = null;
    try { s = JSON.parse(przypomnijSobie(klucz(nazwa)) || 'null'); } catch (e) { s = null; }
    if (!s || !s.pola || !(Date.now() - s.czas < WAZNOSC_MS)) { if (s) usun(nazwa); return null; }
    return s;
  }
  function zapisz(nazwa, pola) { pamietaj(klucz(nazwa), JSON.stringify({ pola, czas: Date.now() })); }
  /* Wartości pól kontenera po id (pola tekstowe, listy, pola wyboru). */
  function zbierz(kontener, filtr) {
    const pola = {};
    kontener.querySelectorAll('input, textarea, select').forEach(el => {
      const typ = (el.type || '').toLowerCase();
      if (['password', 'file', 'button', 'submit', 'hidden', 'radio', 'search'].includes(typ)) return;
      if (TAJNE.test(el.id || '') || TAJNE.test(el.name || '') || /password/.test(el.autocomplete || '')) return;
      if (!el.id || (filtr && !filtr.test(el.id))) return;
      pola[el.id] = typ === 'checkbox' ? !!el.checked : el.value;
    });
    return pola;
  }
  function wypelnij(kontener, pola) {
    Object.keys(pola).forEach(k => {
      const v = pola[k];
      const el = kontener.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(k) : k));
      if (!el || el.disabled) return;
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) return;
      else el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  /* Pilnuje formularza: najpierw (gdy jest szkic różny od stanu wyjściowego) pyta o przywrócenie, potem zapisuje
     każdą zmianę. Zmiana wracająca do stanu wyjściowego kasuje szkic. `opcje.filtr` — wzorzec id pól objętych szkicem. */
  /* Okno ma JEDNO pole treści (#okno-tresc) na wszystkie formularze — słuchacz poprzedniego formularza musi zejść,
     inaczej pisanie w następnym oknie zapisywałoby się pod nazwą poprzedniego szkicu. */
  function odepnij(kontener) {
    if (!kontener) return;
    kontener._szkicNr = (kontener._szkicNr || 0) + 1;      // pytanie „Przywrócić?” starego formularza już nic nie podepnie
    if (kontener._odepnijSzkic) kontener._odepnijSzkic();
  }
  async function przypnij(kontener, nazwa, opcje) {
    const o = opcje || {};
    odepnij(kontener);
    if (!kontener || !wlaczone()) return;
    const nr = kontener._szkicNr;
    const wyjsciowe = zbierz(kontener, o.filtr);
    const s = czytaj(nazwa);
    if (s && JSON.stringify(s.pola) !== JSON.stringify(wyjsciowe)) {
      const d = new Date(s.czas);
      const kiedy = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const przywroc = await potwierdz('Przywrócić niezapisane?',
        `Z ${kiedy} jest tu niezapisany formularz — przywrócić to, co wpisano?`, { tak: 'Przywróć', nie: 'Odrzuć' });
      if (kontener._szkicNr !== nr) return;        // w czasie pytania otworzył się inny formularz — szkic czeka dalej
      if (przywroc) wypelnij(kontener, s.pola); else usun(nazwa);
    } else if (s) usun(nazwa);
    const naZmiane = () => {
      const teraz = zbierz(kontener, o.filtr);
      if (JSON.stringify(teraz) === JSON.stringify(wyjsciowe)) usun(nazwa); else zapisz(nazwa, teraz);
    };
    kontener.addEventListener('input', naZmiane);
    kontener.addEventListener('change', naZmiane);
    kontener._odepnijSzkic = () => {
      kontener.removeEventListener('input', naZmiane);
      kontener.removeEventListener('change', naZmiane);
      kontener._odepnijSzkic = null;
    };
  }
  return { przypnij, odepnij, usun, czytaj, zapisz, zbierz, wypelnij };
})();

/* Klasa na <body> przy otwartej którejkolwiek warstwie. Bez niej strona pod
   spodem przewija się razem z oknem: kierowca przewija długi przegląd, okno
   dojeżdża do końca i palec zaczyna ciągnąć listę pod spodem — po zamknięciu
   okna jest zupełnie gdzie indziej, niż był.                                */
function oznaczOtwarteOkno() {
  const otwarte = ['okno-tlo', 'pytanie-tlo'].some(id => {
    const w = document.getElementById(id);
    return w && !w.classList.contains('ukryty');
  });
  document.body.classList.toggle('okno-otwarte', otwarte);
  // Zamknięcie ostatniej warstwy to moment na odłożone przeładowanie.
  // setTimeout, bo akcja często zamyka okno i w tym samym kroku otwiera
  // następne — sprawdzamy dopiero, gdy kod przycisku skończy swoje.
  if (!otwarte && czekaNaPrzeladowanie) setTimeout(przeladujGdyWolno, 0);
}

/* ------------------------------------------------- nowa wersja w trakcie pracy

   Service worker podmienia program, a strona sama się przeładowuje (uruchom()).
   Przeładowanie w złej chwili kasuje to, co jest na ekranie: kierowca w połowie
   obchodu auta traci okno z czterema zdjęciami, biuro — wpisany termin. Zdjęć
   z aparatu w aplikacji NIE ma w galerii telefonu, więc „zrób jeszcze raz”
   znaczy powrót na plac. Dlatego przy otwartym oknie, pytaniu albo zaczętym
   przeglądzie przeładowanie czeka, aż człowiek skończy.

   moznaPrzeladowacTeraz() to czysta decyzja na opisie chwili, bez DOM-u —
   sprawdzalna w konsoli przeglądarki na dowolnych danych:
     moznaPrzeladowacTeraz({ oknoOtwarte: true })  → false              */
function moznaPrzeladowacTeraz(chwila) {
  const c = chwila || {};
  if (c.oknoOtwarte || c.pytanieOtwarte) return false;
  if (c.ekranMaTresc) return false;          // np. przegląd z licznikiem i zdjęciami
  return true;
}

function biezacaChwila() {
  const widoczna = id => {
    const w = document.getElementById(id);
    return !!w && !w.classList.contains('ukryty');
  };
  return {
    oknoOtwarte: widoczna('okno-tlo'),
    pytanieOtwarte: widoczna('pytanie-tlo'),
    ekranMaTresc: poleMaTresc(document.getElementById('tresc')),
  };
}

let czekaNaPrzeladowanie = false;

function przeladujGdyWolno() {
  if (!czekaNaPrzeladowanie || !moznaPrzeladowacTeraz(biezacaChwila())) return;
  czekaNaPrzeladowanie = false;
  komunikat('Nowa wersja — odświeżam', 'ok');
  setTimeout(() => {
    // Przez te 400 ms ktoś mógł otworzyć okno — wtedy czekamy dalej.
    if (moznaPrzeladowacTeraz(biezacaChwila())) location.reload();
    else czekaNaPrzeladowanie = true;
  }, 400);
}

/* Pytanie „na pewno?" rysuje się w OSOBNEJ warstwie, nad zwykłym oknem.
   Kiedy korzystało z tego samego okna co formularze, zadanie pytania
   nadpisywało formularz, a odpowiedź — obojętnie która — zamykała wszystko.
   Kierowca kasujący jedno rozmazane zdjęcie tracił komplet ujęć.

   opcje: { tak, nie, groznie } (opis zawsze jako tekst — bez wstawiania HTML). Nazwy przycisków bywają ważniejsze od
   pytania — „Zgłoś usterkę" i „Popraw licznik" mówią kierowcy przy aucie
   znacznie więcej niż „Tak" i „Nie". groznie maluje potwierdzenie na czerwono. */
function potwierdz(pytanie, opis, opcje) {
  opcje = opcje || {};
  return new Promise(zwroc => {
    const tlo = document.getElementById('pytanie-tlo');
    document.getElementById('pytanie-tytul').textContent = pytanie || 'Na pewno?';
    document.getElementById('pytanie-tresc').innerHTML =
      opis ? `<p class="slaby">${escHtml(opis)}</p>`
           : '<p class="slaby">Na pewno?</p>';

    const stopka = document.getElementById('pytanie-stopka');
    stopka.innerHTML = '';
    const zakoncz = (odpowiedz) => {
      tlo.classList.add('ukryty');
      oznaczOtwarteOkno();
      document.removeEventListener('keydown', naKlawisz, true);
      zwroc(odpowiedz);
    };
    const naKlawisz = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();          // Escape zamyka pytanie, nie okno pod spodem
      zakoncz(false);
    };

    for (const [napis, klasa, odpowiedz] of [
      [opcje.nie || 'Nie', '', false],
      [opcje.tak || 'Tak', opcje.groznie ? 'glowny niszczacy' : 'glowny', true]]) {
      const b = document.createElement('button');
      b.textContent = napis;
      b.className = klasa;
      b.onclick = () => zakoncz(odpowiedz);
      stopka.appendChild(b);
    }
    tlo.onclick = e => { if (e.target === tlo) zakoncz(false); };
    document.addEventListener('keydown', naKlawisz, true);
    tlo.classList.remove('ukryty');
    oznaczOtwarteOkno();
    (stopka.lastChild || {}).focus?.();
  });
}

/* ------------------------------------------------------------- serwer API */

/* Gdzie szukać danych.

   Aplikacja stoi w dwóch miejscach naraz i to jest celowe:

   — otwarta z programu (biuro, firmowe wifi, tunel) → dane są pod tym samym
     adresem, więc baza jest pusta i wszystko idzie ścieżkami względnymi;
   — otwarta ze stałego adresu na GitHub Pages → tam leży sam wygląd,
     a dane obsługuje komputer w biurze pod adresem tunelu. Ten adres bywa
     inny po każdym uruchomieniu programu, więc NIE jest wpisany w kod —
     aplikacja odczytuje go z pliku adres.json leżącego obok niej.

   Po co ta cała konstrukcja: przeglądarka wiąże kolejkę niewysłanych zdjęć,
   zapisane logowanie i pamięć offline z ADRESEM strony. Gdyby kierowca
   wchodził wprost pod zmieniający się adres tunelu, po każdym restarcie
   programu trafiałby na nowy adres — a komplet zdjęć z placu zostawałby
   pod starym, bez żadnej drogi powrotu. Stały front to rozwiązuje.         */
let API_BAZA = '';

/* Limity czasu zapytań (etap 3, 2026-11-09).

   „Wifi jest, internetu brak” (albo tunel stoi, a komputer w biurze nie
   odpowiada) znaczyło dotąd: zapytanie wisi, aż przeglądarka sama się
   podda — pół minuty i dłużej. Start aplikacji i logowanie czekały na adres.json,
   a kierowca na placu patrzył na kółko. Teraz każde zapytanie ma limit; po jego
   przekroczeniu aplikacja zachowuje się tak, jak przy braku sieci (pamięć
   odpowiedzi, kolejka, logowanie hasłem bez sieci).

   Limit NIGDY nie jest powodem utraty zapisu:
   - zapisy kierowcy idą przez kolejkę w IndexedDB i znikają z niej dopiero po
     potwierdzeniu przez program — przekroczenie czasu to dla kolejki zwykły
     błąd sieci (zapis zostaje, wyśle się ponownie; program rozpoznaje powtórkę
     po numerze operacji, a zdjęcia po odcisku),
   - zapisy biura z numerem operacji (zapisBiura) po przekroczeniu czasu idą do
     pamięci urządzenia i ponawiają się z tym samym numerem,
   - pozostałe zapisy biura mówią wprost, że NIE WIADOMO, czy przeszły (program
     mógł zdążyć) — i nie są ponawiane same, żeby niczego nie podwoić,
   - wysyłka paczki zdjęć (/api/sync) ma limit rosnący z jej wagą, żeby wolne,
     ale działające łącze zdążyło ją donieść.                                  */
const LIMIT_ODCZYTU_MS = 10 * 1000;
const LIMIT_ZAPISU_MS = 20 * 1000;
const LIMIT_SPRAWDZENIA_MS = 8 * 1000;            // /api/zyje — „czy program stoi”
const LIMIT_LOGOWANIA_MS = 12 * 1000;             // logowanie i wejście z GK Trasy
const LIMIT_DLUGICH_ZAPISOW_MS = 60 * 1000;       // program woła wtedy Panel, pocztę albo kasuje pliki
const LIMIT_WYSYLKI_MIN_MS = 60 * 1000;           // /api/sync: tyle przy pustej paczce...
const LIMIT_WYSYLKI_MAKS_MS = 10 * 60 * 1000;
const BAJTOW_NA_MS_WYSYLKI = 15;                  // ...plus 1 ms na każde 15 B (≈ 120 kb/s)
const LIMIT_ADRESU_MS = 6 * 1000;                 // adres.json leży na Pages — bez internetu wisiałby bez końca
const ZAPISY_Z_PANELEM = /^\/api\/(ustaw-konto|zmien-pin|zmien-haslo|panel\/|czyszczenie|poczta\/|kopia|ustawienia|uzytkownicy)/;

function limitCzasu(sciezka, opcje) {
  const s = String(sciezka).split('?')[0];
  const metoda = String((opcje && opcje.method) || 'GET').toUpperCase();
  if (s === '/api/sync') {
    const bajtow = opcje && typeof opcje.body === 'string' ? opcje.body.length : 0;
    return Math.min(LIMIT_WYSYLKI_MAKS_MS, LIMIT_WYSYLKI_MIN_MS + Math.round(bajtow / BAJTOW_NA_MS_WYSYLKI));
  }
  if (s === '/api/zyje') return LIMIT_SPRAWDZENIA_MS;
  if (s === '/api/logowanie' || s === '/api/wejscie') return LIMIT_LOGOWANIA_MS;
  if (metoda === 'GET' || metoda === 'HEAD') return LIMIT_ODCZYTU_MS;
  return ZAPISY_Z_PANELEM.test(s) ? LIMIT_DLUGICH_ZAPISOW_MS : LIMIT_ZAPISU_MS;
}

/* Powtórka NIE podwoi zapisu: odczyt, logowanie, paczka kolejki (uuid operacji) i zapis z numerem operacji. */
function mozeBycPonowione(sciezka, opcje) {
  const s = String(sciezka).split('?')[0];
  const metoda = String((opcje && opcje.method) || 'GET').toUpperCase();
  if (metoda === 'GET' || metoda === 'HEAD' || s === '/api/sync' || s === '/api/logowanie') return true;
  return !!(opcje && opcje.headers && opcje.headers['X-GK-Operacja']);
}

/* fetch z limitem czasu. Po przekroczeniu zapytanie jest przerywane, a błąd ma
   `przekroczonyCzas` — odróżnia „nie odpowiada” od „nie ma sieci”. Limit liczy się do
   nagłówków odpowiedzi (odczyt treści już nie), czyli do chwili, w której wiadomo,
   że ktoś po drugiej stronie żyje. */
async function fetchZLimitem(adres, opcje, limitMs) {
  if (typeof AbortController === 'undefined') return fetch(adres, opcje);     // bardzo stara przeglądarka
  const kontroler = new AbortController();
  let przekroczono = false;
  const zegar = setTimeout(() => { przekroczono = true; kontroler.abort(); }, limitMs);
  try {
    return await fetch(adres, Object.assign({}, opcje, { signal: kontroler.signal }));
  } catch (e) {
    if (!przekroczono) throw e;
    const blad = new Error(`Program w biurze nie odpowiedział w ciągu ${Math.round(limitMs / 1000)} s.`);
    blad.przekroczonyCzas = true;
    throw blad;
  } finally {
    clearTimeout(zegar);
  }
}

/* Ustalenie adresu danych jest WARUNKIEM każdego zapytania, nie krokiem
   startowym obok nich. Formularz logowania jest podpięty od pierwszej chwili,
   a odczyt adres.json trwa — kierowca, który kliknie „Zaloguj" szybciej,
   wysyłałby zapytanie pod adres samego wyglądu i dostawał komunikat
   „serwer odpowiedział czymś, czego program nie rozumie". Zdarzyło się
   w pierwszej próbie tej konstrukcji.

   Stąd wspólna obietnica: kto pierwszy jej potrzebuje, ten ją uruchamia,
   reszta czeka na ten sam wynik. */
let _adresWDrodze = null;

function adresDanychGotowy() {
  if (!_adresWDrodze) _adresWDrodze = ustalBazeApi();
  return _adresWDrodze;
}

async function ustalBazeApi() {
  // Rozpoznanie jest proste: obok kopii na Pages leży adres.json, a obok
  // strony wydawanej przez sam program — nie. Nie zgadujemy z adresu.
  let zapisana = null;
  try { zapisana = await Kolejka.przypomnij('adres-api'); } catch (e) { /* trudno */ }
  try {
    // no-store, bo to jedyny plik, który MUSI być świeży: po nim aplikacja
    // wie, gdzie dziś stoi program.
    const odp = await fetchZLimitem('adres.json?t=' + Date.now(), { cache: 'no-store' }, LIMIT_ADRESU_MS);
    if (odp.ok) {
      const opis = await odp.json();
      if (opis && opis.api) {
        API_BAZA = String(opis.api).replace(/\/+$/, '');
        stan.adresDanych = { ...opis, zrodlo: 'plik' };
        await Kolejka.zapamietaj('adres-api', opis).catch(() => {});
        return;
      }
    }
  } catch (e) { /* brak pliku = zwykłe uruchomienie z programu */ }

  if (zapisana && zapisana.api) {
    // Tu jesteśmy tylko wtedy, gdy adres.json się nie wczytał. Zapamiętany
    // adres istnieje wyłącznie w pamięci TEGO adresu strony, a zapisać go
    // mogła jedynie wcześniejsza udana próba — czyli stoimy na kopii
    // z Pages, której chwilowo brakuje sieci. Program wydający stronę
    // sam z siebie nigdy tu nic nie zapisał, więc nie ma czego pomylić.
    // Bierzemy ostatni znany adres, żeby aplikacja wstała i przyjęła
    // zdjęcia do kolejki.
    API_BAZA = String(zapisana.api).replace(/\/+$/, '');
    stan.adresDanych = { ...zapisana, zrodlo: 'pamiec' };
  }
}

/* Adres tunelu zmienił się W TRAKCIE pracy (D33).

   Tunel „szybki” dostaje nowy adres przy każdym uruchomieniu programu
   w biurze. Program sam wpisuje go do adres.json na Pages, ale aplikacja
   otwarta rano w telefonie trzyma adres z rana — i po restarcie komputera
   w biurze każde zapytanie kończy się błędem sieci (stara nazwa już nie
   istnieje) albo stroną błędu Cloudflare 530/1033. Bez tego kierowca musiałby
   zamknąć i otworzyć aplikację, a tego nikt mu nie powie.

   Dlatego przy takim błędzie czytamy adres.json jeszcze raz i — jeśli adres
   jest inny — przełączamy się bez przeładowania strony. Kolejka niewysłanych
   zdjęć zostaje, bo leży pod adresem aplikacji (Pages), a nie tunelu.
   Najwyżej raz na 30 s: przy prawdziwym braku zasięgu każde zapytanie
   kończy się błędem i bez progu pytalibyśmy Pages w kółko.               */
const ODSTEP_SPRAWDZANIA_ADRESU_MS = 30 * 1000;
let _adresSprawdzony = 0;

async function sprawdzAdresPonownie() {
  const teraz = Date.now();
  if (teraz - _adresSprawdzony < ODSTEP_SPRAWDZANIA_ADRESU_MS) return false;
  _adresSprawdzony = teraz;
  try {
    const odp = await fetchZLimitem('adres.json?t=' + teraz, { cache: 'no-store' }, LIMIT_ADRESU_MS);
    if (!odp.ok) return false;
    const opis = await odp.json();
    if (!opis || typeof opis.api !== 'string' || !/^https?:\/\//.test(opis.api)) return false;
    const nowa = opis.api.replace(/\/+$/, '');
    if (nowa === API_BAZA) return false;
    API_BAZA = nowa;
    stan.adresDanych = { ...opis, zrodlo: 'plik' };
    await Kolejka.zapamietaj('adres-api', opis).catch(() => {});
    return true;
  } catch (e) {
    return false;            // bez zasięgu albo program otwarty wprost (bez adres.json)
  }
}

/* Cloudflare odpowiada 530 (błąd 1033), gdy adres tunelu istnieje, ale nikt
   już za nim nie stoi, a 502, gdy tunel stoi bez programu. To nie są błędy
   programu, tylko znak „szukaj mnie gdzie indziej”. */
function toBladAdresu(odp) {
  return odp.status === 530 || odp.status === 502;
}

/* Jedyne miejsce, w którym idziemy po dane: API.zadanie, logowanie i wejście
   z GK Trasy wołają to samo, więc nowy adres łapie każde z nich.
   Ponawiamy WYŁĄCZNIE po zmianie adresu — stary adres już nie istnieje, więc
   zapis nie mógł tam dojść i nie zdublujemy go (a /api/sync i tak pilnuje
   uuid operacji). Przy niezmienionym adresie oddajemy błąd jak dotąd.       */
async function zapytajProgram(sciezka, opcje) {
  await adresDanychGotowy();
  const limit = limitCzasu(sciezka, opcje);
  let odp;
  try {
    try {
      odp = await fetchZLimitem(API_BAZA + sciezka, opcje, limit);
    } catch (e) {
      if (!await sprawdzAdresPonownie()) throw e;
      // Po PRZEKROCZENIU czasu (nie po błędzie sieci) zapis mógł jednak dojść do starego adresu —
      // pod nowym powtarzamy tylko to, co niczego nie podwoi.
      if (e && e.przekroczonyCzas && !mozeBycPonowione(sciezka, opcje)) throw e;
      odp = await fetchZLimitem(API_BAZA + sciezka, opcje, limit);
    }
    if (toBladAdresu(odp) && await sprawdzAdresPonownie()) {
      odp = await fetchZLimitem(API_BAZA + sciezka, opcje, limit);
    }
  } catch (e) {
    oznaczSerwer(false);
    throw e;
  }
  // 502/503/504/530 — te same kody co KODY_BEZ_PROGRAMU (program albo tunel nie stoi).
  oznaczSerwer([502, 503, 504, 530].indexOf(odp.status) < 0);
  return odp;
}

/* B2 (2026-10-16, jak hala.js → Hala.pasekPolaczenia i GK Trasy): telefon ma sieć,
   a program w biurze (albo tunel) nie odpowiada — pasek mówi „Brak połączenia
   z serwerem”, a nie milczy. Dawniej pasek patrzył tylko na navigator.onLine. */
function oznaczSerwer(odpowiada) {
  // Bardzo wczesny start (i wycinki app.js w testach) nie ma jeszcze stanu ani paska.
  if (typeof stan === 'undefined' || typeof odswiezPasekPolaczenia !== 'function') return;
  const brak = !odpowiada && navigator.onLine;
  if (stan.bezSerwera === brak) return;
  stan.bezSerwera = brak;
  odswiezPasekPolaczenia();
}

/* ----------------------------------------------- praca bez programu w biurze

   Program w biurze bywa nieosiągalny: restart komputera-serwera, zanik prądu,
   zerwany internet. Dawniej każdy ekran biura był wtedy pusty („Nie udało się
   wczytać”). Teraz każda udana odpowiedź GET zostaje w tym urządzeniu
   (IndexedDB, magazyn 'pamiec'), a gdy programu nie ma, ekran dostaje ją
   z pamięci, a wstęga mówi, z której chwili są dane. Gdy program wraca, wstęga
   proponuje odświeżenie — nie przerysowujemy ekranu sami, bo ktoś może właśnie
   pisać w formularzu.

   Zapisy biura dalej wymagają programu: to on ustala stan tras i aut, a dwie
   osoby zmieniające to samo bez połączenia nie miałyby kto rozsądzić. Zapisy
   kierowców idą jak dotąd przez kolejkę (synchronizuj).

   Klucz ma id osoby: na wspólnym komputerze nikt nie zobaczy cudzych danych,
   wylogowanie zabiera wszystko tej osoby, a zalogowanie innej — wszystko
   poprzedniej. Nie zapamiętujemy tego, co otwiera drzwi albo żyje chwilę
   (zaproszenia, linki z kluczem, stan tunelu, Pages, kopii i blokad),
   ani odpowiedzi ponad 2 MB. Sekretów serwer i tak nie oddaje (same flagi
   „ustawiony”).                                                              */
const PAMIEC_ODPOWIEDZI = 'odp:';
const MAKS_ODPOWIEDZI = 2 * 1024 * 1024;        // znaków JSON-a
const MAKS_ODPOWIEDZI_OSOBY = 300;
// szukaj (26.11): każde zapytanie to inny adres — bez programu szukamy w listach z pamięci (szukajZPamieci).
const BEZ_PAMIECI = /^\/api\/(zyje|zdarzenia|push\/|zaproszenie|pages\/|kopia|blokady|gk\/|eksport|szukaj|personalizacja)/;
const KODY_BEZ_PROGRAMU = [502, 503, 504, 530];
const ODSTEP_PROBY_PROGRAMU_MS = 30 * 1000;

const bezProgramu = { od: '', daneZ: '', proba: 0, zapisow: 0 };

function kluczOdpowiedzi(sciezka) {
  return PAMIEC_ODPOWIEDZI + stan.uz.id + ':' + sciezka;
}

function odpowiedzWPamieci(sciezka) {
  return !!(stan.uz && stan.uz.id != null) && !BEZ_PAMIECI.test(String(sciezka).split('?')[0]);
}

async function zapamietajOdpowiedz(sciezka, dane) {
  if (!odpowiedzWPamieci(sciezka)) return;
  let dlugosc = 0;
  try { dlugosc = JSON.stringify(dane).length; } catch (e) { return; }
  if (dlugosc > MAKS_ODPOWIEDZI) return;
  await Kolejka.zapamietaj(kluczOdpowiedzi(sciezka), { dane, czas: new Date().toISOString() });
  bezProgramu.zapisow += 1;
  if (bezProgramu.zapisow % 25 === 0) await przytnijPamiecOdpowiedzi();
}

async function odpowiedzZPamieci(sciezka) {
  if (!odpowiedzWPamieci(sciezka)) return null;
  const w = await Kolejka.przypomnij(kluczOdpowiedzi(sciezka)).catch(() => null);
  return w && w.czas ? w : null;
}

/* Ponad MAKS_ODPOWIEDZI_OSOBY wypadają najstarsze odpowiedzi tej osoby
   (zapytania z datami potrafią mnożyć adresy bez końca). */
async function przytnijPamiecOdpowiedzi() {
  const przedrostek = PAMIEC_ODPOWIEDZI + stan.uz.id + ':';
  const klucze = (await Kolejka.klucze()).filter(k => String(k).startsWith(przedrostek));
  if (klucze.length <= MAKS_ODPOWIEDZI_OSOBY) return;
  const wpisy = [];
  for (const k of klucze) {
    const w = await Kolejka.przypomnij(k).catch(() => null);
    wpisy.push([k, (w && w.czas) || '']);
  }
  wpisy.sort((a, b) => a[1].localeCompare(b[1]));
  for (const [k] of wpisy.slice(0, wpisy.length - MAKS_ODPOWIEDZI_OSOBY)) await Kolejka.zapomnij(k);
}

/* Zabiera zapamiętane odpowiedzi wszystkich osób poza `zostaw` (id osoby;
   null = wszystkich) — przy wylogowaniu i przy zalogowaniu innej osoby. */
async function zapomnijOdpowiedzi(zostaw) {
  const swoje = zostaw == null ? '' : PAMIEC_ODPOWIEDZI + zostaw + ':';
  for (const k of await Kolejka.klucze()) {
    const t = String(k);
    if (t.startsWith(PAMIEC_ODPOWIEDZI) && !(swoje && t.startsWith(swoje))) await Kolejka.zapomnij(k);
  }
}

/* Zapis bez programu: mówimy wprost, że NIE poszedł. Stary tekst („zapisy
   poczekają w telefonie”) jest prawdziwy tylko dla kolejki kierowcy. */
function bladBezProgramu(e, metoda, sciezka) {
  if (metoda === 'GET' || String(sciezka).split('?')[0] === '/api/sync') return e;
  const naCzas = !!(e && e.przekroczonyCzas);
  // Po przekroczeniu czasu program mógł zapis przyjąć, tylko odpowiedź nie doszła — nie mówimy „nie zapisano”.
  const blad = new Error(naCzas
    ? 'Program w biurze nie odpowiedział na czas — nie wiadomo, czy zapis przeszedł. '
      + 'Sprawdź na liście, zanim zapiszesz jeszcze raz.'
    : 'Brak połączenia z programem w biurze — nie zapisano. Spróbuj ponownie, gdy połączenie wróci.');
  blad.bezPolaczenia = true;
  blad.przekroczonyCzas = naCzas;
  return blad;
}

function pracaBezProgramu(czas) {
  if (!bezProgramu.od) bezProgramu.od = new Date().toISOString();
  if (!bezProgramu.daneZ || czas < bezProgramu.daneZ) bezProgramu.daneZ = czas;
  pokazWstegeBezProgramu(false);
  if (!bezProgramu.proba) bezProgramu.proba = setInterval(sprobujProgram, ODSTEP_PROBY_PROGRAMU_MS);
}

function programOdpowiada() {
  if (!bezProgramu.od) return;
  bezProgramu.od = '';
  bezProgramu.daneZ = '';
  clearInterval(bezProgramu.proba);
  bezProgramu.proba = 0;
  pokazWstegeBezProgramu(true);
  wyslijZapisyBiura();
}

async function sprobujProgram() {
  try {
    const odp = await zapytajProgram('/api/zyje', { cache: 'no-store' });
    if (odp.ok) { programOdpowiada(); return true; }
  } catch (e) { /* dalej bez programu */ }
  return false;
}

/* „10:41” dla dzisiejszych danych, „7.10, 10:41” dla starszych. */
function chwilaDanych(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'ostatniego połączenia';
  const godz = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const dzis = new Date();
  return d.toDateString() === dzis.toDateString() ? godz : `${d.getDate()}.${d.getMonth() + 1}, ${godz}`;
}

function pokazWstegeBezProgramu(wrocil) {
  const tresc = document.getElementById('tresc');
  let wstega = document.getElementById('wstega-bez-programu');
  if (!wstega) {
    if (!tresc || !tresc.parentNode) return;
    wstega = document.createElement('div');
    wstega.id = 'wstega-bez-programu';
    tresc.parentNode.insertBefore(wstega, tresc);
  }
  if (wrocil) {
    wstega.className = 'wstega ok';
    wstega.innerHTML = 'Połączenie z programem wróciło. '
      + '<button class="glowny maly" id="btn-odswiez-dane">Odśwież dane</button>';
    wstega.querySelector('#btn-odswiez-dane').onclick = () => { wstega.remove(); odswiezEkran(); };
    return;
  }
  wstega.className = 'wstega uwaga';
  // Test 9.12: kierowca z telefonem czytał „część zmian zapiszesz w tym komputerze” — zdanie z kolejki BIURA (zapisBiura).
  // Kierowca ma własną kolejkę (przegląd, usterka, licznik — wyślą się same), a słowo urządzenia jak na pasku połączenia.
  // Test t_bez_programu bierze z app.js tylko odcinek — funkcje spoza niego sprawdzamy (jak wyżej przy jestBiuro).
  const kierowca = typeof jestBiuro === 'function' && !jestBiuro();
  const komputer = typeof naKomputerze === 'function' ? naKomputerze() : true;
  const czeka = kierowca
    ? `przegląd i usterkę zapiszesz w ${typeof slowoUrzadzenia === 'function' ? slowoUrzadzenia('miejscownik') : 'tym telefonie'} — wyślą się same. `
    : zapisyBiura.ile
      ? `czeka na wysłanie: ${zapisyBiura.ile}. `
      : `część zmian zapiszesz w ${komputer ? 'tym komputerze' : 'tym telefonie'}. `;
  wstega.innerHTML = `Bez połączenia z programem — dane z ${escHtml(chwilaDanych(bezProgramu.daneZ))}, `
    + czeka + '<button class="maly" id="btn-sprobuj-program">Spróbuj teraz</button>';
  wstega.querySelector('#btn-sprobuj-program').onclick = async () => {
    if (!await sprobujProgram()) komunikat('Program dalej nie odpowiada', 'blad');
  };
}

/* ------------------------------------------------- zapisy biura bez programu

   Wybrane zapisy biura (zapisBiura — miejsca wywołania same o tym decydują)
   nie przepadają, gdy programu nie ma: trafiają do pamięci tego urządzenia
   (klucz 'biuro-op:<uuid>'), a ekran od razu pokazuje zmianę, bo funkcja
   `popraw` z miejsca wywołania nanosi ją na zapamiętane odpowiedzi. Gdy program
   wraca, zapisy idą po kolei, każdy z nagłówkiem X-GK-Operacja — program
   pamięta numery przyjętych operacji, więc ponowienie niczego nie podwoi.

   Przed wysłaniem każdy zapis sprawdza, czy dane, na których go zrobiono
   (`zrodla` — adresy GET), nie zmieniły się w programie w międzyczasie
   (np. kierowca zamknął punkt, drugi komputer biura przestawił trasę). Gdy się
   zmieniły — zapis czeka na decyzję człowieka („Wyślij mimo to” / „Porzuć”),
   a kolejka stoi, bo następne zapisy mogą od niego zależeć. Zapis, którego
   program nie przyjął (4xx), zostaje na liście z powodem — nic nie znika samo.

   Nowych rzeczy (zlecenie, pojazd, klient) bez programu się nie zakłada: numer
   nadaje program, a ekran od razu go potrzebuje. Takie zapisy mówią „nie
   zapisano”, jak dotąd.                                                     */
const PAMIEC_ZAPISOW = 'biuro-op:';
const KOMUNIKAT_KOLEJKI_BIURA = 'Zapisane w tym komputerze — wyślę, gdy program odpowie';
const zapisyBiura = { wysyla: false, oczekiwane: {}, ile: 0, lista: [] };

function numerOperacji() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

/* Odcisk odpowiedzi (FNV-1a z JSON-a) — do porównania „czy to się zmieniło”. */
function odcisk(dane) {
  const t = JSON.stringify(dane === undefined ? null : dane);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16) + ':' + t.length;
}

/* Odcisk odpowiedzi-źródła zapisu biura (zrodla w zapisBiura) bez `terminy`.
   Serwer dokłada do pojazdów stan terminów z liczbą dni do daty — ta zmienia
   się o północy sama z siebie i zapis odłożony wieczorem stawał rano jako
   „konflikt”, choć nikt niczego nie ruszył.                                  */
function odciskZrodla(dane) {
  return odcisk(JSON.parse(JSON.stringify(dane === undefined ? null : dane,
    (klucz, wartosc) => (klucz === 'terminy' ? undefined : wartosc))));
}

/* Źródło zapisu biura bywa jednym WPISEM listy (D10, terminy 26.11): { sciezka, id, pola }. Lista terminów niesie
   liczone `dni`/`stan`, które zmieniają się o północy, i wszystkie inne terminy floty — porównanie całej odpowiedzi
   dawałoby fałszywe konflikty. Porównujemy więc tylko wpis o danym `id` i tylko pola, które ktoś może zmienić
   (`pola`). Wpis, którego już nie ma, to też zmiana. Źródło-napis (stare zapisy w kolejce) — jak dotąd, cała odpowiedź. */
function kluczZrodla(z) {
  return z.id == null ? z.sciezka : z.sciezka + '#' + z.id;
}
function odciskWpisuZrodla(z, dane) {
  if (z.id == null) return odciskZrodla(dane);
  const wpis = (Array.isArray(dane) ? dane : [dane]).find(x => x && x.id === z.id) || null;
  if (!wpis || !Array.isArray(z.pola)) return odcisk(wpis);
  const wybrane = {};
  z.pola.forEach(k => { wybrane[k] = wpis[k] === undefined ? null : wpis[k]; });
  return odcisk(wybrane);
}

/* Kolejkowanie zapisów biura jest domyślnie włączone — dla biura i administratora (jak w GK Trasy). Kierowca nie
   używa zapisBiura (jego zapisy idą przez kolejkę telefonu, kolejka.js). Wyłączenie: Moje konto → „Zapisy bez
   połączenia” (klucz tylko tego urządzenia, 'gk-flota.zapis-bez-polaczenia'); zapisy już czekające i tak się wyślą. */
const USTAWIENIE_ZAPISU_BEZ_POLACZENIA = 'zapis-bez-polaczenia';
function kolejkowanieBiuraWlaczone() {
  if (typeof jestBiuro === 'function' && !jestBiuro()) return false;
  return typeof przypomnijSobie !== 'function' || przypomnijSobie(USTAWIENIE_ZAPISU_BEZ_POLACZENIA) !== '0';
}

function bezPolaczeniaZProgramem(e) {
  return !!(e && (e.bezPolaczenia || KODY_BEZ_PROGRAMU.indexOf(e.kod) >= 0));
}

/* Zmiana na obiekcie o danym id — w liście albo w samym obiekcie odpowiedzi. */
function wPamieci(dane, id, zmiana) {
  if (Array.isArray(dane)) dane.forEach(x => { if (x && x.id === id) zmiana(x); });
  else if (dane && dane.id === id) zmiana(dane);
}

async function zapisyBiuraOsoby() {
  if (!stan.uz) return [];
  const lista = [];
  for (const k of await Kolejka.klucze()) {
    if (!String(k).startsWith(PAMIEC_ZAPISOW)) continue;
    const op = await Kolejka.przypomnij(k).catch(() => null);
    if (op && op.uzytkownik === stan.uz.id) lista.push(op);
  }
  return lista.sort((a, b) => a.dodano.localeCompare(b.dodano));
}

/* Nanosi zmianę na zapamiętane odpowiedzi tej osoby; czas danych zostaje. */
async function poprawPamiec(popraw) {
  const przedrostek = PAMIEC_ODPOWIEDZI + stan.uz.id + ':';
  for (const k of await Kolejka.klucze()) {
    const t = String(k);
    if (!t.startsWith(przedrostek)) continue;
    const w = await Kolejka.przypomnij(k).catch(() => null);
    if (!w) continue;
    const przed = odcisk(w.dane);
    const wynik = popraw(t.slice(przedrostek.length), w.dane);
    const dane = wynik === undefined ? w.dane : wynik;
    if (odcisk(dane) !== przed) await Kolejka.zapamietaj(k, { dane, czas: w.czas });
  }
}

/* Zapis biura, który może poczekać. opcje: { opis, zrodla: [adresy GET],
   popraw(sciezka, dane) }. Zwraca odpowiedź programu albo { wKolejce: true }. */
async function zapisBiura(metoda, sciezka, dane, opcje) {
  const o = opcje || {};
  // Opcja „Zapisy bez połączenia” wyłączona (okno „Dane w tym urządzeniu”) — zwyczajny zapis, a bez programu komunikat „nie zapisano”.
  if (!kolejkowanieBiuraWlaczone()) {
    // Opcję można wyłączyć tylko przy pustej kolejce, ale kolejka mogła urosnąć z innej karty: najpierw dowieź zaległe,
    // żeby starszy zapis z kolejki nie nadpisał nowego (to samo auto, ta sama usterka) ani nie zgłosił fałszywego konfliktu.
    const czekajace = async () => (await zapisyBiuraOsoby().catch(() => [])).filter(op => !op.blad).length;
    if (await czekajace()) await wyslijZapisyBiura().catch(() => {});
    // W2 (recenzja 26.11): gdy zaległe dalej czekają (konflikt do decyzji, wysyłka trwa w innej karcie, program
    // zniknął w trakcie), nowy zapis NIE przeskakuje kolejki — staje za nimi, jak przy włączonej opcji.
    if (!await czekajace()) return API.zadanie(metoda, sciezka, dane);
  }
  const op = { uuid: numerOperacji(), metoda, sciezka, dane: dane === undefined ? null : dane,
               opis: o.opis || sciezka, uzytkownik: stan.uz ? stan.uz.id : null,
               dodano: new Date().toISOString(), zrodla: [] };
  // Bez zaległych zapisów i z programem — zwyczajnie, od razu. Zaległe zapisy
  // idą pierwsze: kolejność zmian na tym komputerze ma zostać zachowana.
  // Zapisy z błędem czekają na człowieka i nie idą w kolejce (wyslijZapisyBiura
  // je omija) — nie mogą też na zawsze kierować KAŻDEGO nowego zapisu do kolejki.
  if (!bezProgramu.od && !(await zapisyBiuraOsoby()).filter(op => !op.blad).length) {
    try {
      return await API.zadanie(metoda, sciezka, dane, { 'X-GK-Operacja': op.uuid });
    } catch (e) {
      if (!bezPolaczeniaZProgramem(e)) throw e;
    }
  }
  if (!stan.uz) throw new Error('Zaloguj się ponownie — zapis bez konta nie poczeka');
  for (const z of o.zrodla || []) {
    if (typeof z === 'object' && z) {
      // Wpis listy (kluczZrodla): odcisk z danych, które człowiek miał przed oczami (`dane`), bo dokładnie tego adresu
      // (np. terminy jednego auta razem z zamkniętymi) w pamięci zwykle nie ma.
      const zrodlo = { sciezka: z.sciezka, id: z.id, pola: z.pola || null };
      zrodlo.odcisk = z.dane ? odciskWpisuZrodla(zrodlo, z.dane) : '';
      op.zrodla.push(zrodlo);
      continue;
    }
    const kopia = await odpowiedzZPamieci(z);
    op.zrodla.push({ sciezka: z, odcisk: kopia ? odciskZrodla(kopia.dane) : '' });
  }
  try {
    await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
  } catch (e) {
    // Ani program, ani pamięć urządzenia nie przyjęły zapisu — mówimy to wprost.
    throw new Error('NIE ZAPISANO. ' + poLudzku(e));
  }
  if (o.popraw) await poprawPamiec(o.popraw).catch(() => { /* ekran pokaże stare dane */ });
  await pokazZapisyBiura();
  if (!bezProgramu.od) wyslijZapisyBiura();
  return { ok: true, wKolejce: true };
}

/* Wysyła zaległe zapisy po kolei. Woła ją powrót programu, start aplikacji
   i każdy nowy zapis przy działającym programie. */
async function wyslijZapisyBiura() {
  if (!stan.uz || !stan.token) return;
  // Wysyłka już trwa: zapis dodany w jej trakcie nie był na jej liście — po niej trzeba przejść kolejkę jeszcze raz.
  if (zapisyBiura.wysyla) { zapisyBiura.jeszczeRaz = true; return; }
  zapisyBiura.wysyla = true;
  zapisyBiura.jeszczeRaz = false;
  try {
    for (const op of await zapisyBiuraOsoby()) {
      if (op.blad) continue;                       // czeka na człowieka, nie blokuje
      if (op.konflikt) break;                       // kolejka stoi do decyzji
      if (!op.mimoTo) {
        let zmienione = false;
        for (const z of op.zrodla || []) {
          const teraz = await API.zadanie('GET', z.sciezka);
          if (bezProgramu.od) return;               // odpowiedź z pamięci — programu dalej nie ma
          const oczekiwany = zapisyBiura.oczekiwane[kluczZrodla(z)] || z.odcisk;
          if (oczekiwany && odciskWpisuZrodla(z, teraz) !== oczekiwany) zmienione = true;
        }
        if (zmienione) {
          op.konflikt = new Date().toISOString();
          await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
          break;
        }
      }
      try {
        await API.zadanie(op.metoda, op.sciezka, op.dane === null ? undefined : op.dane,
                          { 'X-GK-Operacja': op.uuid });
      } catch (e) {
        if (bezPolaczeniaZProgramem(e) || !e.kod || e.kod >= 500 || e.kod === 401) return;
        op.blad = poLudzku(e);
        await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
        continue;
      }
      await Kolejka.zapomnij(PAMIEC_ZAPISOW + op.uuid);
      for (const z of op.zrodla || []) {
        try { zapisyBiura.oczekiwane[kluczZrodla(z)] = odciskWpisuZrodla(z, await API.zadanie('GET', z.sciezka)); }
        catch (e) { /* sprawdzi następny zapis */ }
      }
    }
  } catch (e) {
    /* program znowu zniknął w trakcie — następna próba przy jego powrocie */
  } finally {
    zapisyBiura.wysyla = false;
    await pokazZapisyBiura();
    if (zapisyBiura.jeszczeRaz && !bezProgramu.od) { zapisyBiura.jeszczeRaz = false; setTimeout(wyslijZapisyBiura, 0); }
  }
}

/* Wstęga zapisów biura: konflikt i odrzucone (z decyzją człowieka); liczba
   czekających idzie do wstęgi „bez połączenia”. */
async function pokazZapisyBiura() {
  const lista = await zapisyBiuraOsoby().catch(() => []);
  zapisyBiura.lista = lista;
  zapisyBiura.ile = lista.filter(op => !op.blad).length;
  // Żółty pasek „czeka na wysłanie” (10.12.2026). typeof: ten blok (API i zapisy biura) działa też sam, bez reszty
  // aplikacji — w stronach testów pracy bez programu.
  if (typeof odswiezPasekCzeka === 'function') odswiezPasekCzeka();
  if (bezProgramu.od) pokazWstegeBezProgramu(false);
  const tresc = document.getElementById('tresc');
  let wstega = document.getElementById('wstega-zapisy-biura');
  const sprawy = lista.filter(op => op.blad || op.konflikt);
  if (!sprawy.length) {
    if (wstega) wstega.remove();
    return;
  }
  if (!wstega) {
    if (!tresc || !tresc.parentNode) return;
    wstega = document.createElement('div');
    wstega.id = 'wstega-zapisy-biura';
    tresc.parentNode.insertBefore(wstega, tresc);
  }
  wstega.className = 'wstega blad';
  wstega.innerHTML = sprawy.map(op => op.konflikt
    ? `<div>Nie wysłano „${escHtml(op.opis)}”: w programie ktoś to zmienił, gdy nie było połączenia.
        <button class="maly" data-mimo-to="${escHtml(op.uuid)}">Wyślij mimo to</button>
        <button class="maly" data-porzuc="${escHtml(op.uuid)}">Porzuć</button></div>`
    : `<div>Program nie przyjął „${escHtml(op.opis)}”: ${escHtml(op.blad)}
        <button class="maly" data-porzuc="${escHtml(op.uuid)}">Usuń z listy</button></div>`).join('');
  wstega.querySelectorAll('[data-mimo-to]').forEach(b => b.onclick = async () => {
    const op = await Kolejka.przypomnij(PAMIEC_ZAPISOW + b.dataset.mimoTo).catch(() => null);
    if (!op) return;
    op.konflikt = '';
    op.mimoTo = true;
    await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
    await pokazZapisyBiura();
    await wyslijZapisyBiura();
    odswiezEkran();
  });
  wstega.querySelectorAll('[data-porzuc]').forEach(b => b.onclick = async () => {
    await Kolejka.zapomnij(PAMIEC_ZAPISOW + b.dataset.porzuc);
    await pokazZapisyBiura();          // wysyłka w tle mogła właśnie trwać — wstęga od razu
    await wyslijZapisyBiura();
    odswiezEkran();
  });
}

const API = {
  async zadanie(metoda, sciezka, dane, naglowki) {
    const opcje = { method: metoda, headers: Object.assign({}, naglowki || {}) };
    if (stan.token) opcje.headers.Authorization = 'Bearer ' + stan.token;
    if (dane !== undefined) {
      opcje.headers['Content-Type'] = 'application/json';
      opcje.body = JSON.stringify(dane);
    }
    let odp;
    try {
      odp = await zapytajProgram(sciezka, opcje);
    } catch (e) {
      const kopia = metoda === 'GET' ? await odpowiedzZPamieci(sciezka) : null;
      if (kopia) { pracaBezProgramu(kopia.czas); return kopia.dane; }
      throw bladBezProgramu(e, metoda, sciezka);
    }
    if (metoda === 'GET' && KODY_BEZ_PROGRAMU.indexOf(odp.status) >= 0) {
      const kopia = await odpowiedzZPamieci(sciezka);
      if (kopia) { pracaBezProgramu(kopia.czas); return kopia.dane; }
    }
    if (odp.status === 401) {
      // B1 (2026-10-16): jak GK Trasy — znika sam token, profil, kartoteka i kolejka
      // zostają, ekran tylko do odczytu z „Zaloguj się ponownie” (sesjaWygasla).
      // Dawniej wyloguj(true): kierowca z kontem D43 (sesja do końca zaufania
      // urządzenia, 16 h) codziennie lądował na pustym logowaniu bez kartoteki.
      sesjaWygasla();
      throw new Error('Sesja wygasła — zaloguj się ponownie');
    }
    let wynik = null;
    try { wynik = await odp.json(); } catch (e) { wynik = null; }
    if (!odp.ok) {
      const blad = new Error((wynik && wynik.blad) || `Błąd serwera (${odp.status})`);
      // Kod HTTP jest potrzebny tam, gdzie 409 znaczy „zapytaj i ponów",
      // a nie „nie da się" — np. przy kasowaniu zdjęć przez retencję.
      blad.kod = odp.status;
      throw blad;
    }
    programOdpowiada();
    if (metoda === 'GET') zapamietajOdpowiedz(sciezka, wynik).catch(() => { /* pamięć to tylko zapas */ });
    return wynik;
  },
  get(s) { return API.zadanie('GET', s); },
  post(s, d) { return API.zadanie('POST', s, d || {}); },
  del(s) { return API.zadanie('DELETE', s); },
};

/* Opakowanie na akcje uzytkownika: pokazuje kolo, lapie blad, wypisuje go.
   ZWRACA null PRZY BLEDZIE — kazde wywolanie to sprawdza:
   const w = await sprobuj(() => API.post('/api/pojazdy', dane)); if (!w) return;
   Nagie API.get(...) tylko tam, gdzie blad ma byc cichy — zawsze z .catch().  */
async function sprobuj(praca, komunikatSukcesu) {
  zajety(true);
  try {
    const w = await praca();
    if (komunikatSukcesu) komunikat(w && w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : komunikatSukcesu, 'ok');
    return w;
  } catch (e) {
    komunikat(poLudzku(e), 'blad');
    Dzwiek.zagraj('blad');                 // odmowa akcji człowieka — cichy, niski dźwięk
    return null;
  } finally {
    zajety(false);
  }
}

/* --------------------------------------------------------- kolejka offline */

async function doKolejki(op, komunikatSukcesu) {
  // Po odrzuconej sesji ekran jest tylko do odczytu: nowe zapisy dopiero po
  // ponownym zalogowaniu (sesjaWygasla) — jak GK Trasy.
  if (stan.sesjaWygasla) {
    komunikat('Sesja wygasła — zaloguj się ponownie. Nic nie zginęło.', 'blad');
    oknoPonownegoLogowania();
    throw new Error('Sesja wygasła — zaloguj się ponownie');
  }
  // Kto to zapisał. Bez tego kolejka po wylogowaniu przechodzi na następną
  // osobę, która zaloguje się na tym telefonie — serwer odrzuci cudze zdjęcia,
  // a telefon by je skasował. Czyli utrata pracy kierowcy.
  op.uzytkownik = stan.uz ? stan.uz.id : null;
  try {
    await Kolejka.dodaj(op);
  } catch (e) {
    // Cicha porażka w tym miejscu jest najgorsza z możliwych: kierowca widzi
    // ptaszka, a zdjęć nie ma nigdzie. Mówimy wprost i przerywamy.
    komunikat('NIE ZAPISANO. ' + poLudzku(e), 'blad');
    Dzwiek.zagraj('blad');
    throw e;
  }
  await odswiezStanSieci();
  if (!stan.online || stan.trybOffline) zarejestrujSyncKolejki();     // D78: przypomnienie po powrocie sieci
  if (komunikatSukcesu) {
    komunikat(stan.online && !stan.trybOffline ? komunikatSukcesu
      : komunikatSukcesu + ' (wyślę, gdy wróci zasięg)', 'ok');
    // Kluczowy zapis kierowcy (przegląd przyjęty, usterka zgłoszona) — krótki
    // dźwięk potwierdzenia, jak w hali i GK Trasy.
    Dzwiek.zagraj('sukces');
  }
  const wysylka = synchronizuj();
  // Słaby zasięg: telefon uważa, że jest online, ale zapis nie wyszedł. Dźwięk i „zgłoszone”
  // padły przed wysyłką, więc po jej końcu mówimy prawdę — zapis jest w telefonie i czeka.
  if (komunikatSukcesu && stan.online && !stan.trybOffline) {
    wysylka.then(async () => {
      if (stan.synchronizuje) return;                   // trwa inna wysyłka — ona zabierze i ten zapis
      const wciaz = await Kolejka.lista().then(l => l.some(o => o.uuid === op.uuid), () => false);
      if (wciaz) komunikat('Zapisane w telefonie — wyślę, gdy wróci zasięg', 'ok');
    }).catch(() => { /* komunikat dodatkowy, nie może nic zepsuć */ });
  }
  return op;
}

async function synchronizuj(cicho = true) {
  // D78: tryb bez połączenia nie ma tokenu — tylko sprawdzamy, czy program wrócił (i logujemy tę osobę jej hasłem).
  if (stan.trybOffline) { await sprobujWrocicDoSieci(); return; }
  if (stan.synchronizuje || !stan.token || !stan.uz) return;
  // Flagę stawiamy przed pierwszym await. Zdarzenia 'online' i
  // 'visibilitychange' potrafią wypaść w tym samym ticku i bez tego dwie
  // wysyłki ruszyłyby równolegle, dublując zdjęcia.
  stan.synchronizuje = true;
  try {
    // Wysyłamy wyłącznie własne zapisy. Cudze czekają na swojego właściciela.
    const paczka = (await Kolejka.lista()).filter(o => o.uzytkownik === stan.uz.id);
    if (!paczka.length || !navigator.onLine) { await odswiezStanSieci(); return; }
    // Paczkę dobieramy według WAGI, a nie liczby. Dwanaście odczytów licznika
    // waży tyle co nic, ale dwanaście przeglądów ze zdjęciami przekroczyłoby
    // limit serwera (24 MB) i utknęłyby w telefonie na zawsze.
    const LIMIT = 6 * 1024 * 1024;
    const wysylka = [];
    let waga = 0;
    for (const o of paczka) {
      // 'dodano' i 'prob' to sprawy telefonu — serwer ich nie potrzebuje,
      // a przy zdjęciach każdy zbędny bajt zbliża paczkę do limitu.
      const czysta = Object.assign({}, o, { dodano: undefined, prob: undefined });
      const ile = JSON.stringify(czysta).length;
      if (wysylka.length && waga + ile > LIMIT) break;
      wysylka.push(czysta);
      waga += ile;
      if (wysylka.length >= 12) break;
    }
    // Mówimy serwerowi, ile zapisów zostaje w telefonie — biuro musi odróżnić
    // „kierowca nie zrobił przeglądu" od „zrobił, ale stoi bez zasięgu".
    const zostaje = Math.max(0, (await Kolejka.ile().catch(() => 0)) - wysylka.length);
    const wynik = await API.post('/api/sync', { operacje: wysylka, w_kolejce: zostaje });
    for (const p of wynik.przyjete) await Kolejka.usun(p.uuid);

    // Nic nie kasujemy po cichu. Zapis, którego serwer nie przyjął, ląduje
    // na półce odrzuconych — z powodem, do obejrzenia przez człowieka.
    // Zdjęcia z placu są nie do odtworzenia; komunikat znikający po pięciu
    // sekundach nie jest wystarczającym śladem.
    const wgUuid = Object.fromEntries(paczka.map(o => [o.uuid, o]));
    for (const o of wynik.odrzucone) {
      const op = wgUuid[o.uuid];
      if (!op) continue;
      if (o.trwaly) {
        await Kolejka.odrzuc(op, o.blad);
      } else {
        await Kolejka.oznaczProbe(op);
        // Po kilku nieudanych próbach też odkładamy, żeby nie kręcić się
        // w kółko i nie dublować zdjęć przy każdym podejściu.
        if ((op.prob || 0) >= MAKS_PROB) {
          await Kolejka.odrzuc(op, `${o.blad} (nie udało się wysłać ${MAKS_PROB} razy)`);
        }
      }
    }
    if (wynik.przyjete.length && !cicho) {
      const n = wynik.przyjete.length;
      komunikat(`Wysłano ${n} ${odmiana(n, 'zapis', 'zapisy', 'zapisów')}`, 'ok');
    }
    if (wynik.przyjete.length) {
      const zostalo = await Kolejka.ile();
      // `return await`, nie samo `return`: bez czekania `finally` niżej zdejmowało
      // flagę, zanim druga paczka wyszła, i 'online' w tej chwili puszczało
      // równoległą wysyłkę tych samych zdjęć.
      if (zostalo) { stan.synchronizuje = false; return await synchronizuj(cicho); }
      if (EKRANY[stan.ekran] && EKRANY[stan.ekran].poSynchronizacji) {
        EKRANY[stan.ekran].poSynchronizacji();
      }
    }
  } catch (e) {
    if (!cicho) komunikat('Nie udało się wysłać. ' + poLudzku(e), 'blad');
  } finally {
    stan.synchronizuje = false;
    await odswiezStanSieci();
  }
}

/* Kropka w nagłówku: zielona / pomarańczowa (brak sieci albo coś czeka)
   / czerwona pulsująca (coś nie przeszło). Wołana po każdej zmianie kolejki
   i po każdej zmianie stanu sieci.                                          */
async function odswiezStanSieci() {
  stan.online = navigator.onLine;
  try {
    const wszystkie = await Kolejka.lista();
    const moje = stan.uz ? wszystkie.filter(o => o.uzytkownik === stan.uz.id) : wszystkie;
    stan.wKolejce = moje.length;
    stan.zdjecWKolejce = liczbaZdjec(moje);
    stan.obceWKolejce = wszystkie.length - moje.length;
    stan.odrzucone = await Kolejka.ileOdrzuconych();
    stan.bezPamieci = false;
  } catch (e) {
    // Padnięte IndexedDB (tryb prywatny, zablokowane dane witryny, pełna
    // pamięć) znaczy, że kierowca NIE MA gdzie odłożyć zdjęć bez zasięgu.
    // Zamiast wywrócić start aplikacji — bo ta funkcja leci przed ekranem
    // logowania — mówimy o tym wprost i wpuszczamy go do środka.
    stan.wKolejce = 0; stan.zdjecWKolejce = 0; stan.obceWKolejce = 0; stan.odrzucone = 0;
    if (!stan.bezPamieci) {
      stan.bezPamieci = true;
      komunikat(`Pamięć ${slowoUrzadzenia('dopelniacz')} nie odpowiada — bez zasięgu nie zapiszę zdjęć. `
        + 'Zamknij i otwórz aplikację jeszcze raz.', 'blad');
    }
  }
  const kropka = document.getElementById('stan-sieci');
  if (!kropka) return;
  kropka.className = 'stan-sieci' + ((stan.odrzucone || stan.bezPamieci) ? ' odrzucone'
    : (!stan.online ? ' offline' : (stan.wKolejce ? ' czeka' : '')));
  kropka.title = tytulKropkiSieci({ online: stan.online, wKolejce: stan.wKolejce, odrzucone: stan.odrzucone,
    bezPamieci: stan.bezPamieci, komputer: naKomputerze(), zdjecia: stan.zdjecWKolejce });
  const znacznik = document.getElementById('znacznik-kolejki');
  if (znacznik) znacznik.innerHTML = stan.wKolejce ? `${ikonka('klepsydra', 14)}${stan.wKolejce}` : '';
  if (znacznik) znacznik.title = stan.zdjecWKolejce ? opisZdjecWKolejce(stan.zdjecWKolejce) : '';
  odswiezPasekPolaczenia();
  if (typeof odswiezPasekCzeka === 'function') odswiezPasekCzeka();   // jak wyżej: blok działa też sam w testach
}

/* ------------------------------------------------------------- logowanie */

/* Logowanie idzie GOŁYM fetch, a nie przez API — API przy 401 wylogowuje,
   a tutaj 401 znaczy po prostu „złe hasło" i ma zostać w polu pod formularzem.

   Ale adres musi być TEN SAM co w API. Gdy front stoi na GitHub Pages,
   a program w biurze, „/api/logowanie" bez API_BAZA pyta Pages o dane —
   a Pages oddaje stronę „404" w HTML-u. Kierowca widział wtedy „serwer
   odpowiedział czymś, czego program nie rozumie" i nie miał jak wejść,
   choć program stał i odpowiadał. Dlatego czekamy na adres tak samo,
   jak robi to API.zadanie.                                                  */
/* Login osoby tak jak w hubie (login_z_nazwy, GK-KONTA.md §1): małe litery, bez
   polskich znaków, kropki/podkreślenia/myślniki jak spacje, pojedyncze spacje.
   „Krzysztof  Hamrol” = „krzysztof.hamrol” = „krzysztof hamrol”. */
function loginZNazwy(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[._-]+/g, ' ').split(/\s+/).filter(Boolean).join(' ');
}

/* Znaczniki urządzenia (D43, GK-KONTA.md §7.2). Po dobrym haśle program daje
   temu urządzeniu znacznik ważny 16 godzin — od 2026-11-26 (logowanie bez PIN-ów)
   służy już tylko logowaniu hasłem BEZ SIECI (gk-offline.js). Trzymamy go
   PER OSOBA (na wspólnym telefonie loguje się kilka osób): mapa login → {z, do}
   pod kluczem 'znaczniki' (przedrostek gk-flota., klucz bez zmian). Klucze po
   loginZNazwy: wpisane imię i nazwisko, login i imię z konta. Wylogowanie
   znacznika NIE kasuje. Kasuje go odpowiedź „wymagane_haslo”. */
const Znaczniki = {
  wszystkie() {
    try {
      const m = JSON.parse(przypomnijSobie('znaczniki') || '{}');
      return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
    } catch (e) { return {}; }
  },
  dla(ident) {
    const w = this.wszystkie()[loginZNazwy(ident)];
    return w && w.z && Date.parse(w.do) > Date.now() ? w : null;
  },
  zapamietaj(klucze, z, doKiedy) {
    if (!z) return;
    const m = this.wszystkie();
    const teraz = Date.now();
    Object.keys(m).forEach(k => { if (!(Date.parse((m[k] || {}).do) > teraz)) delete m[k]; });
    klucze.map(loginZNazwy).filter(Boolean).forEach(k => { m[k] = { z, do: doKiedy }; });
    pamietaj('znaczniki', JSON.stringify(m));
  },
  zapomnij(ident) {
    const m = this.wszystkie();
    const w = m[loginZNazwy(ident)];
    if (!w) return;
    Object.keys(m).forEach(k => { if ((m[k] || {}).z === w.z) delete m[k]; });
    pamietaj('znaczniki', JSON.stringify(m));
  },
};

/* Pole sekretu (STYL-GK §2). Od 2026-11-26 (właściciel: „całkowicie usunąć PIN z logowania”)
   zawsze „Hasło” z pełną klawiaturą — bez trybu PIN i bez linków przełączania PIN/hasło
   (dawne `przelacz` jest pomijane). Funkcja zostaje, bo pilnuje podpisu i atrybutów pola
   także w oknie „Zaloguj się ponownie”. Kierowca, którego jedynym sekretem są 4 cyfry
   (konto tutejsze albo z GK Trasy), wpisuje je tutaj — to jego hasło. */
const ETYKIETA_SEKRETU = 'Hasło';
function poleSekretu({ ident, sekret, etykieta, przelacz }) {
  function rysuj() {
    if (etykieta) etykieta.textContent = ETYKIETA_SEKRETU;
    sekret.type = 'password';
    sekret.inputMode = 'text';
    sekret.maxLength = 128;
    sekret.autocomplete = 'current-password';
    sekret.dataset.tryb = 'haslo';
    if (przelacz) przelacz.hidden = true;
    return 'haslo';
  }
  if (ident) ident.addEventListener('input', rysuj);
  rysuj();
  return { odswiez: rysuj, tryb: () => 'haslo' };
}

/* Reguły nowego hasła (D43 §7.1) — te same co w programie i w hubie (blad_hasla);
   tu tylko podpowiadamy od razu, serwer sprawdza sam. Hasło: min. 8 znaków, byle nie haslo123. */
function bledyHasla({ stare, nowe, powtorz, nazwa, wymagajStarego }) {
  const b = [];
  stare = String(stare || '').trim(); nowe = String(nowe || '').trim(); powtorz = String(powtorz || '').trim();
  if (wymagajStarego && !stare) b.push('Wpisz obecne hasło.');
  // D46: oczywiste hasło, powtórzony znak, imię i nazwisko wolno — tylko długość i nie hasło startowe.
  if (nowe.length < 8) b.push('Nowe hasło: min. 8 znaków (litery, cyfry, znaki).');
  else if (nowe.length > 128) b.push('Hasło może mieć najwyżej 128 znaków.');
  else if (nowe.toLowerCase() === 'haslo123') b.push('„haslo123” to hasło startowe — wpisz nowe.');
  if (nowe && stare && nowe === stare) b.push('Nowe hasło musi być inne niż obecne.');
  if (nowe && powtorz !== nowe) b.push('Powtórzone hasło nie zgadza się z nowym.');
  return b;
}

/* Odpowiedź programu na logowanie albo ustawienie konta. Tunel albo firmowe
   proxy potrafi oddać stronę błędu w HTML-u zamiast JSON-a — wtedy zdanie po
   polsku zamiast angielskiego wyrzutu parsera. */
async function odpowiedzLogowania(odp) {
  try {
    return await odp.json();
  } catch (e) {
    throw new Error('Serwer odpowiedział czymś, czego program nie rozumie. '
      + 'Sprawdź adres albo spróbuj za chwilę.');
  }
}

async function zaloguj(login, pin) {
  await adresDanychGotowy();
  // D43: pole „znacznik” idzie ZAWSZE (null, gdy go nie ma) — po nim program
  // poznaje, że ta wersja umie okno „Ustaw hasło”. Pole sekretu nazywa się „pin” (nazwa bez zmian).
  const zn = Znaczniki.dla(login);
  let odp, wynik;
  try {
    odp = await zapytajProgram('/api/logowanie', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, pin, znacznik: zn ? zn.z : null, offline: !!(gkOffline() && gkOffline().mozliwy()),
                             urzadzenie: navigator.userAgent.slice(0, 110) }),
    });
    if ([502, 503, 504, 530].indexOf(odp.status) >= 0) throw new Error('Brak połączenia z programem w biurze.');
    wynik = await odpowiedzLogowania(odp);
  } catch (e) {
    // D78: brak sieci albo programu w biurze — hasłem bez sieci, gdy ta osoba ma tu ważny znacznik (16 h od hasła przy sieci).
    const bezSieci = await zalogujBezSieci(login, pin, zn);
    if (bezSieci) return bezSieci;
    throw e;
  }
  if (!odp.ok) {
    const blad = new Error(wynik.blad || 'Nie udało się zalogować');
    blad.kodBledu = wynik.kod || '';
    blad.kod = odp.status;
    // „Logowanie PIN-em wyłączone” (4 cyfry na koncie z hasłem z Panelu): znacznik tej osoby na tym urządzeniu
    // jest dla programu podejrzany — zapominamy go, jak zawsze przy wymagane_haslo.
    if (blad.kodBledu === 'wymagane_haslo') {
      Znaczniki.zapomnij(login);
    }
    throw blad;
  }
  if (wynik.do_ustawienia && wynik.do_ustawienia.length) {
    // Hasło startowe: sesja tylko do okna „Ustaw hasło”.
    const blad = new Error('Ustaw nowe hasło, żeby wejść.');
    blad.kodBledu = 'do_ustawienia';
    blad.ustawienie = Object.assign({}, wynik, { wpisany: login });
    throw blad;
  }
  return przyjmijLogowanie(wynik, login);
}

/* ------------------------------------------- D78: praca bez połączenia (gk-offline.js)

   Właściciel 2026-10-19: „Tracąc internet nic nie przerywasz, działasz dalej, a po jego odzyskaniu dane trafiają
   w docelowe miejsca.” Bez sieci kierowca loguje się HASŁEM (od 2026-11-26; ważny znacznik tego telefonu, 16 h od
   hasła przy sieci, weryfikator „gk-offline-2”). Tryb bez połączenia nie ma tokenu — synchronizuj nic nie wysyła;
   zapisy czekają z autorem = ta osoba. Po powrocie sieci: logowanie hasłem z pamięci strony (nigdy z dysku) i wysyłka
   JEJ tokenem; po przeładowaniu strony (hasła w pamięci nie ma) — ekran logowania z jej imieniem. Ten sam układ co
   GK Trasy (app.js). */
let hasloBezSieci = '';
// gk-offline.js mógł się nie wczytać (stara kopia strony, testy z samym app.js) — wtedy po prostu bez trybu bez sieci.
function gkOffline() { return typeof GKOffline !== 'undefined' ? GKOffline : null; }
async function zalogujBezSieci(login, pin, zn) {
  let r;
  try {
    if (!gkOffline()) return null;
    r = await gkOffline().zaloguj(Kolejka, login, String(pin || '').trim(), zn);
  } catch (e) {
    if (e && e.kodBledu === 'wymagane_haslo') Znaczniki.zapomnij(login);
    throw e;
  }
  if (!r || r.profil.rola !== 'kierowca') return null;      // biuro bez sieci — jak dotąd (D78)
  zapomnijStanOsoby();
  stan.token = '';
  zapomnijKlucz('token');
  stan.uz = r.profil;
  stan.trybOffline = { login, id: r.profil.id, do: r.do };
  hasloBezSieci = String(pin).trim();
  zakonczTrybDoOdczytu();
  await Kolejka.zapamietaj('profil', stan.uz).catch(() => {});
  await Kolejka.zapamietaj('sesja-offline', stan.trybOffline).catch(() => {});
  odswiezPasekPolaczenia();
  return stan.uz;
}
/* zostaw = login do wpisania na ekranie logowania (sieć wróciła po przeładowaniu, minęło 16 h) albo null. */
async function zakonczBezSieci(zostaw) {
  if (!stan.trybOffline) return;
  stan.trybOffline = null;
  hasloBezSieci = '';
  await Kolejka.zapomnij('sesja-offline').catch(() => {});
  if (zostaw !== null && zostaw !== undefined) {
    stan.uz = null;
    pokazLogowanie();
    const pole = document.getElementById('pole-loginu');
    if (pole && !pole.value) { pole.value = zostaw; if (stan.poleLogowania) stan.poleLogowania.odswiez(); }
    komunikat('Połączenie wróciło — wpisz hasło, żeby wysłać zapisy z tego urządzenia.', 'ok');
  }
  odswiezPasekPolaczenia();
}
let wracamDoSieci = false;
async function sprobujWrocicDoSieci() {
  const t = stan.trybOffline;
  if (!t || wracamDoSieci) return;
  if (!(Date.parse(t.do) > Date.now())) { await zakonczBezSieci(t.login); return; }
  wracamDoSieci = true;
  try {
    if (hasloBezSieci) {
      const zn = Znaczniki.dla(t.login);
      let odp, wynik;
      try {
        odp = await zapytajProgram('/api/logowanie', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ login: t.login, pin: hasloBezSieci, znacznik: zn ? zn.z : null, offline: !!(gkOffline() && gkOffline().mozliwy()),
                                 urzadzenie: navigator.userAgent.slice(0, 110) }) });
        if ([502, 503, 504, 530].indexOf(odp.status) >= 0) return;            // tunel jeszcze nie stoi
        wynik = await odp.json();
      } catch (e) { return; }                                                 // dalej bez sieci
      if (!odp.ok || (wynik.do_ustawienia && wynik.do_ustawienia.length)) { await zakonczBezSieci(t.login); return; }
      await przyjmijLogowanie(wynik, t.login);
      await odswiezStanSieci();
      synchronizuj(false);
      return;
    }
    try {
      const odp = await zapytajProgram('/api/zyje', { cache: 'no-store' });
      if ([502, 503, 504, 530].indexOf(odp.status) >= 0) return;
    } catch (e) { return; }
    await zakonczBezSieci(t.login);
  } finally {
    wracamDoSieci = false;
  }
}
/* Background Sync (Android/Chromium): przy powrocie sieci sw.js pokaże „N zapisów czeka — otwórz aplikację”
   (token leży w localStorage, którego worker nie czyta — wysyła dopiero otwarta aplikacja). */
function zarejestrujSyncKolejki() {
  try {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(r => (r && r.sync ? r.sync.register('gk-kolejka') : null)).catch(() => {});
  } catch (e) { /* stara przeglądarka */ }
}

/* Zalogowano (logowanie albo „Ustaw hasło”): znacznik do Znaczniki,
   token i profil do pamięci. */
/* Stan ekranów należący do osoby: token do zdjęć (TokenZdjec, przeglady.js)
   i zapamiętane filtry list. Bez tego następna osoba na tym samym komputerze
   oglądała zdjęcia na tokenie poprzedniej (biuro → kierowca: cudze zdjęcia
   przez 20 minut) i wchodziła w jej filtry i ostatnio otwarte auto.         */
/* Pamięć filtrów list na osobę (STYL-GK §8 „pamięć filtrów”, jak w GK Trasy i Panelu): filtry Floty, Terminów,
   Przeglądów i Usterek wracają po ponownym wejściu albo po wylogowaniu i zalogowaniu tej samej osoby na tym urządzeniu.
   Klucz „filtry.<login>” (przedrostek gk-flota. dokłada pamietaj), tylko dodany — żaden istniejący klucz się nie zmienia.
   Nie pamiętamy tego, co otwiera drzwi albo szybko się starzeje: wpisanego szukania i wybranego miesiąca przeglądów
   (zapamiętany stary miesiąc ukrywałby bieżące przeglądy). Zapis przy wylogowaniu, zmianie osoby i schowaniu karty. */
const FILTRY_OSOBY = ['_filtrFloty', '_filtrProtokolow', '_filtrUsterek', '_filtrTerminow'];
const FILTRY_BEZ_PAMIECI = ['szukaj', 'okres'];
// Przeglądy: status też bez pamięci. Biuro, które raz wybrało „zatwierdzone”, następnego dnia
// otwierałoby Przeglądy bez kolejki „do sprawdzenia” (recenzja 25.11, D9); wejście z pulpitu
// ustawia status samo, a bez niego ekran zaczyna od „do sprawdzenia”.
const FILTRY_BEZ_PAMIECI_NA_EKRANIE = { _filtrProtokolow: ['status'] };
function filtrBezPamieci(nazwa, klucz) {
  return FILTRY_BEZ_PAMIECI.includes(klucz) || (FILTRY_BEZ_PAMIECI_NA_EKRANIE[nazwa] || []).includes(klucz);
}
function kluczFiltrowOsoby() {
  return stan.uz && stan.uz.login ? 'filtry.' + String(stan.uz.login).toLowerCase() : '';
}
function zapiszFiltryOsoby() {
  const klucz = kluczFiltrowOsoby();
  if (!klucz) return;
  const paczka = {};
  for (const nazwa of FILTRY_OSOBY) {
    if (!stan[nazwa]) continue;
    paczka[nazwa] = Object.fromEntries(Object.entries(stan[nazwa]).filter(([k]) => !filtrBezPamieci(nazwa, k)));
  }
  if (Object.keys(paczka).length) pamietaj(klucz, JSON.stringify(paczka));
}
/* Filtr ekranu: z pamięci tej sesji, a gdy go nie ma — domyślny z zapisem osoby nałożonym na wartości domyślne
   (znane klucze i ten sam typ; reszta z pamięci jest ignorowana, więc stary albo uszkodzony zapis nic nie psuje). */
function filtrOsoby(nazwa, domyslny) {
  if (stan[nazwa]) return stan[nazwa];
  const f = Object.assign({}, domyslny);
  try {
    const zapis = JSON.parse(przypomnijSobie(kluczFiltrowOsoby()) || '{}')[nazwa] || {};
    for (const k of Object.keys(domyslny)) {
      if (!filtrBezPamieci(nazwa, k) && k in zapis && typeof zapis[k] === typeof domyslny[k]) f[k] = zapis[k];
    }
  } catch (e) { /* uszkodzony zapis — zostają wartości domyślne */ }
  return (stan[nazwa] = f);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') zapiszFiltryOsoby(); });
window.addEventListener('pagehide', zapiszFiltryOsoby);

function zapomnijStanOsoby() {
  zapiszFiltryOsoby();
  if (typeof TokenZdjec !== 'undefined') TokenZdjec.zapomnij();
  delete stan._filtrProtokolow; delete stan._filtrFloty;
  delete stan._filtrUsterek; delete stan._pojazdProtokolu;
  delete stan._filtrTerminow; delete stan.ustawieniaCzesc;
  // Pole „Szukaj” w nagłówku: listy, tekst w polu, wyniki i odpowiedzi „w locie”
  // poprzedniej osoby nie mogą trafić do następnej na tym samym telefonie.
  if (typeof szukajZapomnij === 'function') szukajZapomnij();
  // Wstęga „Połączenie z programem wróciło” dotyczyła poprzedniej osoby i jej ekranu.
  const wrocilo = document.getElementById('wstega-bez-programu');
  if (wrocilo && wrocilo.classList.contains('ok')) wrocilo.remove();
}

async function przyjmijLogowanie(odpowiedz, wpisany) {
  zapomnijStanOsoby();
  const wynik = Object.assign({}, odpowiedz);
  if (wynik.znacznik) Znaczniki.zapamietaj([wpisany, wynik.login, wynik.imie], wynik.znacznik, wynik.znacznik_do);
  delete wynik.znacznik;                     // znacznik nie idzie do profilu w IndexedDB
  delete wynik.offline;                      // weryfikator hasła też nie (D78 — osobny rekord niżej)
  // D78: weryfikator hasła bez sieci dla znacznika tego telefonu (albo żaden — stare hasło bez sieci już nie wpuszcza).
  // Tylko kierowca (jego telefon); biuro bez sieci — jak dotąd odczyt z pamięci i kolejka zapisów biura.
  if (gkOffline()) await gkOffline().zapamietaj(Kolejka, wynik, wynik.rola === 'kierowca' ? odpowiedz.offline : null,
                             [wpisany, wynik.login, wynik.imie]).catch(() => {});
  await zakonczBezSieci(null);               // zwykła sesja zastępuje tryb bez sieci
  // Kto był tu ostatnio. Po wygasłej sesji (sesjaWygasla) jego profil i kartoteka
  // celowo zostały w telefonie — przy tej samej osobie to one pozwalają wrócić bez
  // utraty czegokolwiek. INNA osoba nie może jednak dostać cudzej kartoteki (jak
  // przy wylogowaniu). Kolejki nie ruszamy: cudze zapisy czekają na właściciela.
  let poprzedni = stan.uz;
  if (!poprzedni) poprzedni = await Kolejka.przypomnij('profil').catch(() => null);
  if (poprzedni && poprzedni.id !== wynik.id) {
    await Kolejka.zapomnij('slowniki').catch(() => { /* zaraz i tak nadpisze */ });
    stan.pojazdy = []; stan.kierowcy = []; stan.ustawienia = {};
  }
  stan.token = wynik.token;
  // Zapis tokenu ZAWSZE w try/catch — tryb prywatny nie może zablokować wejścia.
  pamietaj('token', wynik.token);
  stan.uz = wynik;
  zakonczTrybDoOdczytu();
  await zapomnijOdpowiedzi(wynik.id).catch(() => { /* wejście ważniejsze */ });
  // Bez zapamiętanego profilu kierowca nie wejdzie jutro rano na placu bez
  // zasięgu: nie ma z czego odtworzyć roli i ekran zostaje pusty.
  await Kolejka.zapamietaj('profil', wynik).catch(() => { /* wejście ważniejsze */ });
  return wynik;
}

/* Wejście z GK Trasy (GK Transport): kierowca dotyka „Moje auto" w GK Trasy
   i trafia tu z jednorazowym kodem w adresie (#wejscie=…). Kod wymieniamy
   na zwykłą sesję — kierowca nie ma pamiętać drugiego logowania.

   Gołe fetch z tego samego powodu co zaloguj(): 401 znaczy tu „link wygasł"
   i ma zostać na ekranie logowania, a nie wylogować kogoś, kto tu był. */
function kodWejsciaZAdresu() {
  const znaleziony = /(?:^#|&)wejscie=([A-Za-z0-9_-]+)/.exec(location.hash || '');
  return znaleziony ? znaleziony[1] : '';
}

async function wejdzKodem(kod) {
  await adresDanychGotowy();
  const odp = await zapytajProgram('/api/wejscie', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kod, urzadzenie: navigator.userAgent.slice(0, 110) }),
  });
  let wynik;
  try { wynik = await odp.json(); } catch (e) {
    throw new Error('Serwer odpowiedział czymś, czego program nie rozumie. '
      + 'Sprawdź adres albo spróbuj za chwilę.');
  }
  if (!odp.ok) throw new Error(wynik.blad || 'Nie udało się wejść z Panelu Zarządczego SP');
  zapomnijStanOsoby();
  stan.token = wynik.token;
  pamietaj('token', wynik.token);
  if (wynik.powrot) pamietaj('gk_powrot', wynik.powrot);
  stan.uz = wynik;
  await Kolejka.zapamietaj('profil', wynik).catch(() => { /* wejście ważniejsze */ });
  return wynik;
}

/* Powrót do GK Trasy. Jeden napis w jednym miejscu — pokazuje go menu
   i ekran „Moje auto". Adres sprawdzamy także tutaj, choć sprawdził go
   serwer: w pamięci przeglądarki może leżeć cokolwiek, a „javascript:"
   pod przyciskiem wykonałby cudzy kod w aplikacji floty. */
const NAPIS_POWROTU = 'Panel Zarządczy SP';          // przed napisem stoi ikona strzalka-lewo (htmlPowrotu)
const htmlPowrotu = () => ikonka('strzalka-lewo') + escHtml(NAPIS_POWROTU);

function adresPowrotu() {
  if (!stan.uz || stan.uz.rola !== 'kierowca') return '';
  const adres = przypomnijSobie('gk_powrot');
  return /^https?:\/\//i.test(adres) ? adres : '';
}

function przyciskPowrotu() {
  return adresPowrotu()
    ? `<div class="przyciski"><button data-powrot style="width:100%">${
        htmlPowrotu()}</button></div>` : '';
}

function podepnijPowrot(pole) {
  pole.querySelectorAll('[data-powrot]').forEach(b => {
    b.onclick = () => { const adres = adresPowrotu(); if (adres) location.href = adres; };
  });
}

/* Wylogowanie kasuje token i słowniki, ale NIE kolejkę offline — i pyta,
   gdy coś w niej czeka.                                                     */
async function wyloguj(cicho) {
  if (!cicho) {
    const czeka = stan.wKolejce;
    if (czeka && !await potwierdz(
      `W kolejce ${odmiana(czeka, 'czeka', 'czekają', 'czeka')} ${czeka} ${
        odmiana(czeka, 'zapis', 'zapisy', 'zapisów')}`,
      `Zostaną w ${slowoUrzadzenia('miejscownik')} i wyślą się, gdy zalogujesz się ponownie. `
      + 'Nikt inny ich nie wyśle ani nie skasuje. Wylogować?')) return;
    // Razem z końcem sesji program wypisuje ten telefon z powiadomień TEJ osoby —
    // na wspólnym telefonie następna osoba nie może dostawać cudzych spraw.
    const sub = await Powiadomienia.subskrypcja();
    try { await API.post('/api/wyloguj', sub ? { push_endpoint: sub.endpoint } : {}); }
    catch (e) { /* trudno, i tak wychodzimy */ }
  }
  const ktoWyszedl = stan.uz ? stan.uz.id : null;
  stan.token = ''; stan.uz = null;
  zapomnijKlucz('token');
  zakonczTrybDoOdczytu();
  // 10.12.2026: żółty pasek i kropka „nowe” należą do osoby — po wylogowaniu znikają; kopia listy powiadomień też
  // (jej treść to sprawy firmy, jak kartoteka floty niżej).
  odswiezPasekCzeka();
  pokazNoweNaDzwonku(false);
  if (ktoWyszedl != null) Kolejka.zapomnij(PAMIEC_POWIADOMIEN + ':' + ktoWyszedl).catch(() => {});
  if (stan.trybOffline) { stan.trybOffline = null; hasloBezSieci = ''; Kolejka.zapomnij('sesja-offline').catch(() => {}); }
  // Adres powrotu należy do tej sesji — następna osoba na tym telefonie
  // nie ma dostać przycisku do cudzej instalacji GK Trasy.
  zapomnijKlucz('gk_powrot');
  // Kartoteka floty i profil zostawały w telefonie po wylogowaniu — bezterminowo,
  // bo nic ich nigdy nie kasowało. Zgubiony albo oddany telefon oddawał wtedy
  // komuś obcemu całą flotę z numerami VIN i polisami.
  // KOLEJKI I ODRZUCONYCH NIE RUSZAMY: to jedyny egzemplarz zdjęć, które
  // czekają na zasięg. Klucza 'motyw' też nie — to ustawienie telefonu.
  try {
    await Kolejka.zapomnij('slowniki');
    await Kolejka.zapomnij('profil');
    await zapomnijOdpowiedzi(null);
  } catch (e) { /* brak pamięci nie może zatrzymać wylogowania */ }
  stan.pojazdy = []; stan.kierowcy = []; stan.ustawienia = {};
  zapomnijStanOsoby();
  pokazLogowanie();
}

/* ------------------------------------------- B1: sesja wygasła (jak GK Trasy)

   Dawniej 401 w trakcie pracy wołało wyloguj(true): znikał profil, kartoteka floty
   i zapamiętane odpowiedzi, a kierowca z kontem D43 (sesja do końca zaufania
   urządzenia, 16 h) codziennie rano lądował na pustym logowaniu.
   Teraz: token znika (i tak nie działa), ale profil, kartoteka i KOLEJKA ZOSTAJĄ.
   Ekran zostaje — tylko do odczytu, z wstęgą „Zaloguj się ponownie”. Ta sama osoba
   loguje się w okienku i wraca tam, gdzie była; czekające zapisy wysyłają się same.
   Inna osoba — jak zwykłe logowanie (przyjmijLogowanie): cudza kartoteka znika. */
function sesjaWygasla() {
  // D78: w trybie bez połączenia tokenu nie ma od początku — 401 znaczy tylko „program już odpowiada”.
  if (stan.trybOffline) { sprobujWrocicDoSieci(); return; }
  stan.token = '';
  zapomnijKlucz('token');
  // Bez profilu nie ma czego pokazywać do odczytu (np. sam start aplikacji) —
  // tam uruchom() pokaże zwykły ekran logowania.
  if (!stan.uz || stan.sesjaWygasla) return;
  stan.sesjaWygasla = true;
  document.body.classList.add('sesja-wygasla');
  let wstega = document.getElementById('wstega-sesji');
  const tresc = document.getElementById('tresc');
  if (!wstega && tresc && tresc.parentNode) {
    wstega = document.createElement('div');
    wstega.id = 'wstega-sesji';
    wstega.className = 'wstega uwaga wstega-sesji';
    tresc.parentNode.insertBefore(wstega, tresc);
  }
  if (wstega) {
    wstega.innerHTML = `Sesja wygasła — zapisy czekają w ${slowoUrzadzenia('miejscownik')}. `
      + '<button class="glowny maly" id="btn-zaloguj-ponownie">Zaloguj się ponownie</button>';
    wstega.querySelector('#btn-zaloguj-ponownie').onclick = oknoPonownegoLogowania;
  }
}

function zakonczTrybDoOdczytu() {
  stan.sesjaWygasla = false;
  document.body.classList.remove('sesja-wygasla');
  const wstega = document.getElementById('wstega-sesji');
  if (wstega && wstega.remove) wstega.remove();
}

/* Logowanie w okienku nad ekranem tylko do odczytu — nic pod spodem nie znika. */
function oknoPonownegoLogowania() {
  const login = (stan.uz && stan.uz.login) || '';
  okno({
    tytul: 'Zaloguj się ponownie',
    tresc: `<p class="male">Nic nie zginęło — zapisy z ${slowoUrzadzenia('dopelniacz')} wyślą się po zalogowaniu.</p>
      <label>Imię i nazwisko
        <input id="pl-login" autocomplete="username" autocapitalize="none" autocorrect="off"
               spellcheck="false" value="${escHtml(login)}"></label>
      <label><span id="pl-etykieta">Hasło</span>
        <input id="pl-pin" type="password" autocomplete="current-password" maxlength="128"></label>
      <div class="blad-logowania" id="pl-blad"></div>`,
    poOtwarciu: pole => {
      stan.polePonownego = poleSekretu({ ident: pole.querySelector('#pl-login'), sekret: pole.querySelector('#pl-pin'),
                                         etykieta: pole.querySelector('#pl-etykieta') });
    },
    przyciski: [
      { napis: 'Później', klik: z => z() },
      { napis: 'Zaloguj', klasa: 'glowny', klik: async z => {
        const blad = document.getElementById('pl-blad');
        blad.textContent = '';
        const poprzedni = stan.uz ? stan.uz.id : null;
        const ekran = stan.ekran;
        zajety(true);
        try {
          await zaloguj(document.getElementById('pl-login').value.trim(),
            document.getElementById('pl-pin').value);
          z();
          await poZalogowaniuPonownie(poprzedni, ekran);
        } catch (e) {
          if (e && e.kodBledu === 'do_ustawienia') {
            oknoUstawieniaKonta(e.ustawienie, () => poZalogowaniuPonownie(poprzedni, ekran));
            return;
          }
          blad.textContent = poLudzku(e);
          if (e && e.kodBledu === 'wymagane_haslo') {
            document.getElementById('pl-pin').value = '';
            if (stan.polePonownego) stan.polePonownego.odswiez();
          }
        } finally {
          zajety(false);
        }
      } },
    ],
  });
}

async function poZalogowaniuPonownie(poprzedni, ekran) {
  if (stan.uz.id !== poprzedni) {
    await wejdzDoAplikacji();                  // inna osoba: od zera, jak zwykłe logowanie
    return;
  }
  await odswiezStanSieci();
  synchronizuj(false);
  if (ekran) pokazEkran(ekran);                // świeże dane w tym samym miejscu
}

function pokazLogowanie() {
  // Ekran logowania (start bez sesji, wylogowanie, sesja odrzucona) — wygląd URZĄDZENIA, nie poprzedniej osoby.
  Personalizacja.bezKonta();
  document.getElementById('aplikacja').classList.add('ukryty');
  document.getElementById('ekran-logowania').classList.remove('ukryty');
  document.getElementById('blad-logowania').textContent = '';
  document.getElementById('form-logowania').reset();
  if (stan.poleLogowania) stan.poleLogowania.odswiez();
  pokazInfoKont();
}

/* „Konto zakłada Menedżer w Panelu Zarządczym GK → Ustawienia → Pracownicy.” — tylko
   gdy konta naprawdę przychodzą z Panelu. Pyta /api/zyje (bez logowania);
   brak odpowiedzi = brak linii, logowanie na to nie czeka. */
async function pokazInfoKont() {
  const linia = document.getElementById('info-kont');
  try {
    await adresDanychGotowy();
    const odp = await zapytajProgram('/api/zyje');
    const w = odp.ok ? await odp.json() : {};
    if (linia) linia.hidden = !(w && w.konta_z_panelu);
    // Ta sama odpowiedź mówi, czy konta są już w D43 (konta z Panelu). Od 2026-11-26 tylko zapamiętujemy
    // (klucz 'd43' bez zmian) — pole sekretu i tak pisze zawsze „Hasło”.
    stan.trybD43 = !!(w && w.d43);
    pamietaj('d43', stan.trybD43 ? '1' : '');
  } catch (e) { if (linia) linia.hidden = true; }
  if (stan.poleLogowania) stan.poleLogowania.odswiez();
}

/* Okno „Ustaw hasło” (D43 §7.4, STYL-GK §2): pierwsze logowanie hasłem startowym.
   Od 2026-11-26 bez PIN-u (dawne „Ustaw hasło i PIN”). Sesja z logowania służy
   wyłącznie temu oknu; po zapisie osoba jest zalogowana i idzie dalej(). */
function oknoUstawieniaKonta(u, dalej, bladNaStart) {
  // G1 (9.12): konto tutejsze GK Flota (serwer podaje zrodlo: '') — hasło działa tylko tutaj, nie „we wszystkich”.
  const tutejsze = u.zrodlo === '';
  const gdzie = tutejsze ? 'w GK Flota' : 'we wszystkich aplikacjach GK';
  okno({
    tytul: 'Ustaw hasło', konto: true,
    tresc: `
      <p class="konto-kto"><b>${escHtml(u.imie)}</b></p>
      <p class="konto-drobne">Hasło startowe działa tylko przy pierwszym logowaniu. Nowe hasło działa ${gdzie}.</p>
      <label>Nowe hasło (min. 8 znaków)<input id="us-haslo" type="password"
          autocomplete="new-password" maxlength="128"></label>
      <label>Powtórz nowe hasło<input id="us-haslo2" type="password" autocomplete="new-password"
          maxlength="128"></label>
      <p class="blad-ustawienia" id="us-blad" role="alert">${escHtml(bladNaStart || '')}</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz i wejdź', klasa: 'glowny', klik: async z => {
        const blad = document.getElementById('us-blad');
        const v = id => (document.getElementById(id) || {}).value || '';
        const bledy = bledyHasla({ nowe: v('us-haslo'), powtorz: v('us-haslo2'), nazwa: u.imie });
        if (bledy.length) { blad.textContent = bledy.join(' '); return; }
        blad.textContent = '';
        zajety(true);
        try {
          await adresDanychGotowy();
          const odp = await zapytajProgram('/api/ustaw-konto', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + u.token },
            body: JSON.stringify({ haslo: v('us-haslo').trim(), offline: !!(gkOffline() && gkOffline().mozliwy()),
                                   urzadzenie: navigator.userAgent.slice(0, 110) }),
          });
          const w = await odpowiedzLogowania(odp);
          if (!odp.ok) {
            blad.textContent = w.blad || 'Nie udało się zapisać — spróbuj jeszcze raz.';
            return;
          }
          await przyjmijLogowanie(w, u.wpisany);
          z();
          komunikat(`Hasło ustawione — działa ${gdzie}.`, 'ok');
          if (dalej) await dalej();
        } catch (e) {
          blad.textContent = poLudzku(e);
        } finally {
          zajety(false);
        }
      } },
    ],
    poOtwarciu: pole => { const p = pole.querySelector('input'); if (p) p.focus(); },
  });
}

/* --------------------------------------------------------------- ekrany */

// Z wielkiej litery, jak role w oknie konta aplikacji hali (STYL-GK §3). Nazwy z zatwierdzonej listy N8 (25.11):
// „Administrator Floty” (rola `flota_admin`, konto awaryjne); ta sama tabela co NAZWY_ROL we flotex.py.
const NAZWA_ROLI = { admin: 'Administrator Floty', biuro: 'Biuro', kierowca: 'Kierowca' };
/* Nazwa roli KONTA (jak w GK Trasy): program podaje `etykieta_roli` — „Menedżer” dla Menedżera z Panelu (rola hali
   `admin`). Bez niej (starszy program, profil sprzed zmiany, brak sieci) — tabela wyżej. Tylko napis. */
function etykietaRoli(u) {
  return (u && u.etykieta_roli) || NAZWA_ROLI[u && u.rola] || (u && u.rola) || '';
}

/* Trzy role, dwa progi. 'biuro' to wszystko, co robi się w biurze;
   'administrator' to dodatkowo konta i Ustawienia. Kierowca nie widzi ani
   jednego, ani drugiego. Te dwie funkcje to JEDYNY sposób pytania o rolę
   w całym froncie — porównania stan.uz.rola === 'admin' rozsiane po plikach
   ekranów rozjeżdżają się z progiem serwera przy pierwszej zmianie ról.     */
function jestBiuro() { return !!stan.uz && stan.uz.rola !== 'kierowca'; }
function jestAdministratorem() { return !!stan.uz && stan.uz.rola === 'admin'; }

/* Pasek dolny (tylko telefon): dokładnie cztery pozycje na rolę,
   [nazwa_ekranu, nazwa_ikony, napis]; ikona to nazwa z GKIkony (gk-ikony.js, STYL-GK §8), nie emoji.
   Menu boczne stoi w HTML-u, pasek dolny nie. Najwyżej 4 ekrany + „Więcej” (STYL-GK §2). */
const PASEK_BIURA = [['pulpit', 'pulpit', 'Pulpit'], ['pojazdy', 'pojazd', 'Flota'],
                     ['terminy', 'plan', 'Terminy'], ['przeglady', 'raporty', 'Przeglądy']];
/* U kierowcy „W razie awarii" zajmuje jedno z czterech miejsc kciuka — i to
   nie jest hojność, tylko jedyny ekran, którego szuka się w pośpiechu, w nocy
   i jedną ręką. Menu boczne kierowcy to te same cztery pozycje (etap 2
   poprawek UI); instrukcja awaryjna to zakładka „Pomoc w drodze” (do 2026-11-17 „Awaria” — myliła się z „Usterką”), a historia
   własnych przeglądów to odnośnik na dole ekranu „Przegląd” — do historii
   zagląda się raz na miesiąc, na spokojnie.                                 */
const PASEK_KIEROWCY = [['moj', 'pojazd', 'Moje auto'], ['przeglad', 'aparat', 'Przegląd'],
                        ['usterki', 'awaria', 'Usterka'], ['awaria', 'ratunek', 'Pomoc', 'Pomoc w drodze']];

function menuDlaRoli() {
  const biuro = jestBiuro();
  document.querySelectorAll('.tylko-biuro').forEach(e => e.classList.toggle('ukryty', !biuro));
  document.querySelectorAll('.tylko-administrator')
    .forEach(e => e.classList.toggle('ukryty', !jestAdministratorem()));
  document.querySelectorAll('.tylko-kierowca').forEach(e => e.classList.toggle('ukryty', biuro));
  // D103: biuro/administrator z przypisanym autem (albo oznaczony w Panelu jako „Kierowca GK Flota”) ma w menu
  // bocznym „Moje auto” i „Przegląd” — te same ekrany co kierowca, na jego własnym aucie.
  if (biuro && stan.uz && stan.uz.moje_auto) {
    document.querySelectorAll('button.tylko-kierowca[data-ekran="moj"], button.tylko-kierowca[data-ekran="przeglad"]')
      .forEach(e => e.classList.remove('ukryty'));
  }

  const dolne = (biuro ? PASEK_BIURA : PASEK_KIEROWCY).filter(([e]) => EKRANY[e]);
  const pasek = document.getElementById('pasek-dolny');
  // Spójność 10.12 (decyzja właściciela, F3): w pasku kierowcy krótko „Pomoc” (jedna linia jak pozostałe podpisy); pełna nazwa
  // „Pomoc w drodze” zostaje w nagłówku ekranu, w menu bocznym i jako nazwa przycisku dla czytnika ekranu (czwarty element).
  pasek.innerHTML = dolne.map(([e, i, n, pelna]) =>
    `<button data-ekran="${e}"${pelna ? ` aria-label="${pelna}" title="${pelna}"` : ''}><span class="i">${GKIkony.html(i, 24)}</span><span>${n}</span></button>`).join('');
  pasek.querySelectorAll('button').forEach(b => b.onclick = () => pokazEkran(b.dataset.ekran));
  // D65: „☰ Więcej” zawsze ostatnie na dolnym pasku — jak w aplikacjach hali
  // (STYL-GK, D64); otwiera menu boczne z resztą ekranów. ☰ w nagłówku zniknęło.
  pasek.insertAdjacentHTML('beforeend',
    `<button type="button" data-wiecej><span class="i">${GKIkony.html('wiecej', 24)}</span><span>Więcej</span></button>`);
  pasek.querySelector('[data-wiecej]').onclick = otworzMenu;

  // Powrót do GK Trasy — tylko kierowca, który przyszedł stamtąd linkiem.
  const powrot = document.getElementById('menu-powrot');
  if (powrot) {
    powrot.innerHTML = htmlPowrotu();
    powrot.classList.toggle('ukryty', !adresPowrotu());
    powrot.onclick = () => { const adres = adresPowrotu(); if (adres) location.href = adres; };
  }

  // Telefon do biura (kierowca, numer z Ustawienia → Firma). Kody QR aplikacji i uprawnienia — w Ustawieniach (10.12 wieczór).
  const telBiura = document.getElementById('btn-menu-biuro');
  if (telBiura) {
    const numer = typeof telefonBiura === 'function' ? telefonBiura() : '';
    telBiura.classList.toggle('ukryty', biuro || !numer);
    telBiura.title = numer ? 'Numer do biura: ' + numer : '';
  }
  wpiszWersjeWMenu();

  // Pozycja menu bez zarejestrowanego ekranu znika z widoku.
  // Program składa pięć plików ekranów; gdy któregoś zabraknie w wersji
  // wgranej na komputer biura, przycisk zostaje, ale nic nie robi — a martwy
  // przycisk uczy człowieka, że cały program jest zepsuty, i przestaje on
  // ufać także tym, które działają.
  document.querySelectorAll('.menu button[data-ekran]').forEach(b => {
    if (!EKRANY[b.dataset.ekran]) b.classList.add('ukryty');
  });
}

/* Brak routera i adresów #/… — nawigacja to wołanie funkcji z parametrem:
   pokazEkran('pojazd', { id: 14 }). Odświeżenie strony wraca na ekran
   domyślny roli, i to jest celowe: kierowca po restarcie telefonu ma
   zobaczyć swoje auto, a nie ostatnie okno sprzed tygodnia.                 */
async function pokazEkran(nazwa, parametry) {
  // Dymek „i” (jak liczymy) nie zostaje nad innym ekranem po przejściu z Pulpitu (przegląd UI 2026-11-27).
  if (typeof MiaryFloty !== 'undefined') MiaryFloty.zamknij();
  // „Ustawienia” (kod ekranu 'administracja', decyzja właściciela 10.12.2026 wieczór) to jedna pozycja menu z częściami w grupach.
  // Dawne osobne wejścia — hasz #ekran=…, wstęgi alarmów („Pokaż w Ustawieniach”), powiadomienia, stare linki — trafiają do
  // swojej części: konta/ustawienia (administrator), kierowcy i zaproszenie (biuro). Ekrany `konta`, `ustawienia`, `kierowcy`
  // i `zaproszenie` zostają w rejestrze, bo to one rysują zawartość części (administracja.js → czescZEkranu).
  if (nazwa !== 'administracja' && EKRANY.administracja && typeof czescZEkranu === 'function') {
    const czesc = czescZEkranu(nazwa, parametry);
    if (czesc) {
      parametry = Object.assign({}, parametry, { czesc });
      nazwa = 'administracja';
    }
  }
  const ekran = EKRANY[nazwa];
  const tresc = document.getElementById('tresc');
  if (!ekran) {
    // Ekran, którego nie ma w rejestrze, to brakujący plik .js — mówimy o tym
    // wprost zamiast zostawiać pusty ekran bez jednego słowa wyjaśnienia.
    tresc.innerHTML = `<div class="karta"><h2>Tej części programu tu nie ma</h2>
      <p class="slaby">Ekran „${escHtml(nazwa)}" nie został wczytany. Dotknij
      kropki połączenia u góry („Dane w tym urządzeniu”) i pokaż serwisantowi stemple wersji.</p></div>`;
    return;
  }
  if (ekran.tylkoBiuro && !jestBiuro()) return;
  if (ekran.tylkoAdministrator && !jestAdministratorem()) return;
  stan.ekran = nazwa;
  stan.parametryEkranu = parametry || {};
  document.getElementById('tytul-ekranu').textContent = ekran.tytul;
  document.querySelectorAll('.menu button[data-ekran], .pasek-dolny button[data-ekran]')
    .forEach(b => {
      b.classList.toggle('wybrany', b.dataset.ekran === nazwa);
      if (b.dataset.ekran === nazwa) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  zamknijMenu();
  tresc.innerHTML = '<div class="pusto">Wczytuję…</div>';
  window.scrollTo(0, 0);
  try {
    await ekran.rysuj(tresc, parametry || {});
  } catch (e) {
    tresc.innerHTML = `<div class="karta"><h2>Nie udało się wczytać</h2>
      <p class="slaby">${escHtml(poLudzku(e))}</p>
      <button class="glowny" id="btn-jeszcze-raz">Spróbuj ponownie</button></div>`;
    tresc.querySelector('#btn-jeszcze-raz').onclick = () => pokazEkran(nazwa, parametry);
  }
  // Wyjście z zaczętego przeglądu na inny ekran — odłożona nowa wersja może wejść.
  if (czekaNaPrzeladowanie) przeladujGdyWolno();
}

/* Przerysowanie tego, co stoi na widoku — po zapisie, po zamknięciu okna,
   po udanej wysyłce kolejki. Zapamiętane parametry znaczą, że karta pojazdu
   wraca na TEN SAM pojazd, a nie na pierwszy z brzegu.                      */
function odswiezEkran() {
  if (stan.ekran) pokazEkran(stan.ekran, stan.parametryEkranu);
}

function otworzMenu() {
  document.getElementById('menu').classList.add('otwarte');
  document.getElementById('zaslona').classList.add('widoczna');
}
function zamknijMenu() {
  document.getElementById('menu').classList.remove('otwarte');
  document.getElementById('zaslona').classList.remove('widoczna');
}

/* ------------------------------------------------------ dane podstawowe */

/* Słowniki: flota, wykaz kierowców i ustawienia. Wszystkie trzy lądują też
   w telefonie, bo bez nich ekran kierowcy na placu jest pusty.

   /api/kierowcy jest adresem biura — kierowca dostaje stamtąd 403 i to NIE
   jest awaria, tylko normalny stan rzeczy. Stąd .catch(() => []) przy tej
   jednej pozycji, a nie wokół całej trójki.                                 */
async function wczytajSlowniki() {
  try {
    /* Instrukcja awaryjna jedzie tą samą drogą co reszta słowników i to jest
       jej JEDYNY sens: kierowca otwiera ją w nocy, na poboczu, z jedną kreską
       zasięgu albo bez żadnej. Gdyby ekran pytał o nią serwer dopiero przy
       otwarciu, byłaby pusta dokładnie wtedy, kiedy jest potrzebna.         */
    const [pojazdy, kierowcy, ustawienia, instrukcje] = await Promise.all([
      API.get('/api/pojazdy'),
      // Przegląd UI 2026-11-27: kierowca nie pyta (403 = czerwony wpis w konsoli przy każdym wczytaniu).
      jestBiuro() ? API.get('/api/kierowcy').catch(() => []) : Promise.resolve([]),
      API.get('/api/ustawienia'),
      API.get('/api/instrukcje').catch(() => []),
    ]);
    stan.pojazdy = pojazdy; stan.kierowcy = kierowcy; stan.ustawienia = ustawienia;
    stan.instrukcje = instrukcje;
    await Kolejka.zapamietaj('slowniki', { pojazdy, kierowcy, ustawienia, instrukcje })
      .catch(() => { /* brak pamięci boli dopiero jutro, nie teraz */ });
  } catch (e) {
    const kopia = await Kolejka.przypomnij('slowniki').catch(() => null);
    if (kopia) {
      stan.pojazdy = kopia.pojazdy || []; stan.kierowcy = kopia.kierowcy || [];
      stan.ustawienia = kopia.ustawienia || {};
      stan.instrukcje = kopia.instrukcje || [];
      komunikat('Brak połączenia — pracuję na danych z ostatniej synchronizacji');
    } else {
      stan.pojazdy = []; stan.kierowcy = []; stan.ustawienia = {};
      stan.instrukcje = [];
      komunikat('Brak połączenia i brak kopii danych na tym urządzeniu', 'blad');
    }
  }
}

/* Lista ujęć obowiązkowych przychodzi z serwera razem z ustawieniami —
   front NIE trzyma własnej kopii. Serwer i tak sprawdza komplet przy
   domykaniu przeglądu, więc dwie listy znaczyłyby telefon, który melduje
   „gotowe", i serwer, który tego nie przyjmuje.                             */
function ujeciaObowiazkowe() {
  return (stan.ustawienia.ujecia || []).filter(u => u.obowiazkowe);
}
function punktyPrzegladu() {
  return stan.ustawienia.punkty || [];
}

/* Przeglądarki wpuszczają tryb offline (service worker) tylko na localhost
   albo po HTTPS. Pod zwykłym http://192.168… jest wyłączony i nie da się tego
   obejść — więc zamiast po cichu nie działać, mówimy o tym wprost.          */
function trybOffline() {
  if (!('serviceWorker' in navigator)) {
    return {
      pelny: false,
      opis: 'ograniczony',
      wyjasnienie: 'Aplikacja trzyma zdjęcia i odczyty bez zasięgu i wysyła je po powrocie, '
        + 'ale musi być otwarta od wyjazdu. Otwórz ją jeszcze na firmowym wifi. '
        + 'Pełną pracę bez zasięgu włącza dopiero adres z https:// — biuro uruchamia go '
        + 'w Ustawieniach, w karcie „Tunel”.',
    };
  }
  return {
    pelny: true,
    opis: 'pełny',
    // „urządzenia”, nie „telefonu” — to samo okno widzi biuro na komputerze.
    wyjasnienie: 'Aplikacja otwiera się i działa bez zasięgu, także po ponownym '
      + 'uruchomieniu urządzenia.',
  };
}

/* ---------------------------------------------------------------- konto */

/* Trzy stemple wersji obok siebie: pliki na dysku serwera, skrypt wczytany
   do przeglądarki i arkusz wczytany do przeglądarki. Gdy się różnią,
   przeglądarka chodzi na starej albo mieszanej kopii — i to widać od razu,
   bez zgadywania. To ta ramka, którą komunikat o mieszance każe pokazać
   serwisantowi.                                                             */
/* Wersja dla ludzi bez starego przedrostka („wersja 6752eefd56ab”, nie flotex-…). */
function wersjaDlaLudzi(w) {
  return String(w || '?').replace(/^(flotex|gk-flota)-/, '');
}

/* Stopka okna konta: sama wersja. Ramka ze stemplami (stempelWersji) jest
   diagnostyką — widzi ją tylko administrator; reszta dostaje ją wyłącznie
   wtedy, gdy przeglądarka ma mieszankę wersji (z przyciskiem „Odśwież”). */
function stopkaWersji() {
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : stan.uz.wersja;
  // Pełna wersja techniczna w podpowiedzi (title) — dla serwisu, jak w hali (aktualizacja.js → wpiszWersje).
  return `<p class="konto-drobne wersja-stopka" title="${escHtml(`program ${stan.uz.wersja || '?'} · aplikacja ${skrypt}`)}">wersja ${escHtml(wersjaDlaLudzi(skrypt))}</p>`;
}

function stempelWersji() {
  const dysk = (stan.uz && stan.uz.wersja) || '?';
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : '?';
  const arkusz = (getComputedStyle(document.documentElement)
    .getPropertyValue('--wersja-arkusza') || '?').replace(/['"\s]/g, '') || '?';
  // Przy dwóch adresach „dysk" i „skrypt" to DWIE RÓŻNE KOPIE programu, więc
  // i podpisy muszą mówić, co z czym porównujemy. „Przeglądarka ma starą
  // kopię" przy aplikacji na Pages byłoby po prostu nieprawdą.
  const osobno = !!API_BAZA;
  const mieszanka = skrypt !== arkusz;
  const doPublikacji = !mieszanka && dysk !== '?' && dysk !== skrypt;
  const zgodne = !mieszanka && !doPublikacji;
  const naglowek = mieszanka ? 'Przeglądarka ma mieszankę wersji programu'
    : doPublikacji ? (osobno ? 'Aplikacja kierowców jest starsza niż program w biurze'
                             : 'Przeglądarka ma starą kopię programu')
    : 'Program aktualny';
  // Odświeżenie czyści pamięć przeglądarki, więc pomaga WYŁĄCZNIE na mieszankę.
  // Przy nieopublikowanej wersji nie zmieniłoby nic — poza skasowaniem
  // kierowcy trybu offline.
  const naprawialne = mieszanka;
  if (!jestAdministratorem()) {
    return !naprawialne ? '' : `
    <div class="wstega blad" id="stempel-wersji" style="margin-top:10px">
      <b>${naglowek}</b>
      <button class="maly" id="btn-odswiez-program" style="margin-top:8px">Odśwież program</button>
    </div>`;
  }
  // Wszystko zgodne: administrator dostaje stemple zwinięte pod „wersja X”, a nie
  // niebieską ramkę w środku okna konta (STYL-GK §3: na dole samo „wersja X”).
  if (zgodne) {
    return `<details class="konto-wersja" id="stempel-wersji"><summary>Szczegóły wersji</summary>
      ${osobno ? 'program w biurze' : 'pliki na dysku'}: <code>${escHtml(dysk)}</code><br>
      ${osobno ? 'aplikacja na GitHub Pages' : 'skrypt w przeglądarce'}: <code>${escHtml(skrypt)}</code><br>
      arkusz w przeglądarce: <code>${escHtml(arkusz)}</code></details>`;
  }
  return `
    <div class="wstega ${zgodne ? 'info' : 'blad'}" id="stempel-wersji" style="margin-top:10px">
      <b>${naglowek}</b>
      <div class="male" style="margin-top:6px; font-weight:400">
        ${osobno ? 'program w biurze' : 'pliki na dysku'}: <code>${escHtml(dysk)}</code><br>
        ${osobno ? 'aplikacja na GitHub Pages' : 'skrypt w przeglądarce'}: <code>${escHtml(skrypt)}</code><br>
        arkusz w przeglądarce: <code>${escHtml(arkusz)}</code>
      </div>
      ${doPublikacji && osobno ? `<div class="male" style="margin-top:6px">
        Aplikację na GitHub Pages wysyła Panel Zarządczy GK — sprawdź
        Ustawienia → <b>Dostęp z telefonów → Stały adres (GitHub Pages)</b>.</div>` : ''}
      ${naprawialne ? `<button class="maly" id="btn-odswiez-program" style="margin-top:8px">
        Odśwież program</button>` : ''}
    </div>`;
}

/* Czy przeglądarka chodzi na MIESZANCE wersji — i tylko wtedy naprawa.

   Mieszanka zdarza się przy jednym mrugnięciu sieci, bo service worker podaje
   wtedy pojedynczy plik z kopii. Nic tego nie zgłasza: stary i nowy plik
   parsują się tak samo poprawnie, aplikacja po prostu zachowuje się nie tak,
   jak w kodzie. Poznaje się ją po tym, że SKRYPT i ARKUSZ — dwa pliki z tej
   samej paczki — mają różne stemple.

   Stempel „z dysku" to osobna sprawa i wolno mu się różnić. Przy jednym
   adresie znaczył to samo, bo serwer wydawał dokładnie te pliki, które
   przeglądarka miała wczytać. Przy dwóch adresach — wygląd z GitHub Pages,
   dane z biura — to DWIE NIEZALEŻNE KOPIE: biuro aktualizuje program
   u siebie, a paczka na Pages zmienia się dopiero wtedy, gdy hub Panelu
   Kierownika ją wyśle (D42 — program sam niczego na GitHub nie wysyła).
   Różnica jest wtedy normalnym stanem rzeczy,
   a nie awarią przeglądarki.

   Ten warunek raz już był postawiony na stemplu z dysku i kosztowałby
   dokładnie to, przed czym cały tryb offline ma chronić: kierowcy na placu
   bez zasięgu aplikacja kasowała service workera i całą pamięć podręczną,
   po czym przeładowywała się na stronę błędu sieci. Zdjęcia zostawały
   w telefonie, ale nie było już czym ich otworzyć.                          */
async function sprawdzSpojnoscWersji() {
  const dysk = (stan.uz && stan.uz.wersja) || '';
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : '';
  const arkusz = (getComputedStyle(document.documentElement)
    .getPropertyValue('--wersja-arkusza') || '').replace(/['"\s]/g, '');
  const znanyDysk = !!dysk && dysk !== '?';

  // API_BAZA niepuste znaczy: wygląd i dane stoją pod różnymi adresami.
  const osobneAdresy = !!API_BAZA;
  const mieszanka = (skrypt !== arkusz)
    || (!osobneAdresy && znanyDysk && dysk !== skrypt);

  if (!mieszanka) {
    // Paczka jest spójna, tylko starsza niż program w biurze. Mówimy o tym
    // TEMU, KTO MOŻE TO NAPRAWIĆ — kierowca nie ma dostępu do Ustawień
    // i dostałby ostrzeżenie, z którym nie ma co zrobić.
    if (osobneAdresy && znanyDysk && dysk !== skrypt && jestBiuro()) {
      komunikat('Kierowcy mają starszą wersję aplikacji niż program w biurze. '
        + 'Aplikację na GitHub Pages wysyła Panel Zarządczy GK — sprawdź Ustawienia → Dostęp z telefonów → Stały adres (GitHub Pages).', 'blad');
    }
    return;
  }

  // Bez zasięgu kasowanie pamięci podręcznej jest nie do odrobienia: po
  // przeładowaniu nie ma skąd wziąć plików i kierowca zostaje ze stroną
  // błędu sieci. Mieszanka jest uciążliwa, brak aplikacji na placu — nie.
  if (!navigator.onLine) {
    komunikat('Program chodzi na mieszance wersji. Naprawię to przy '
      + 'najbliższym zasięgu — na razie pracuj dalej.', 'blad');
    return;
  }

  // BEZ TEGO BLOKU PROGRAM WPADA W PĘTLĘ. Gdy stemple naprawdę różnią się
  // w samej paczce (ktoś poprawił plik i nie uruchomił zbuduj.py),
  // przeładowanie niczego nie zmienia: aplikacja wstaje, znowu widzi różnicę,
  // znowu się przeładowuje — i tak w kółko, bez jednego komunikatu na ekranie.
  // Jedna próba na sesję, na TĘ parę stempli.
  const proba = skrypt + '|' + arkusz;
  let juzProbowano = false;
  try { juzProbowano = sessionStorage.getItem(PRZEDROSTEK_PAMIECI + 'naprawa-wersji') === proba; }
  catch (e) { /* tryb prywatny */ }
  if (juzProbowano) {
    komunikat('Przeglądarka chodzi na mieszance wersji programu. '
      + 'Dotknij kropki połączenia u góry („Dane w tym urządzeniu”) i pokaż tę ramkę serwisantowi.', 'blad');
    return;
  }
  try { sessionStorage.setItem(PRZEDROSTEK_PAMIECI + 'naprawa-wersji', proba); } catch (e) { /* trudno */ }
  komunikat('Porządkuję pliki programu — chwila…', 'ok');
  await odswiezProgram();
}

/* Czyści pamięć podręczną aplikacji i wczytuje ją od nowa. Dane firmy są na
   serwerze, a niewysłane zapisy w IndexedDB — tego NIE ruszamy.

   Tylko SWOJE: worker tej strony (getRegistration bez listy) i pamięci
   „flotex-…”. Na wspólnym źródle GitHub Pages (D33) getRegistrations()
   i caches.keys() oddają też workery i pamięci GK Trasy i aplikacji hali —
   naprawa floty zabierałaby im tryb offline.                                */
async function odswiezProgram() {
  try {
    if ('serviceWorker' in navigator) {
      const moja = await navigator.serviceWorker.getRegistration();
      if (moja) await moja.unregister();
    }
    if (window.caches) {
      const klucze = await caches.keys();
      await Promise.all(klucze.filter(k => k.startsWith('flotex-')).map(k => caches.delete(k)));
    }
  } catch (e) { /* i tak przeładujemy */ }
  location.reload();
}

/* Zasada nowego hasła w jednym miejscu — okno konta i okno krótkiego hasła mówią
   to samo co serwer: od 2026-11-26 nowe hasło KAŻDEGO konta (także kierowcy) ma
   min. 8 znaków (dawniej kierowca: PIN 4 cyfry). Pełna klawiatura. */
function opisNowegoHasla() {
  return 'min. 8 znaków';
}

/* „Dane w tym urządzeniu” w Moim koncie: licznik i „Wyślij teraz” tylko wtedy,
   gdy coś czeka (STYL-GK §3, jak w hali — przy zerze sam przycisk tylko mylił).
   Po wysyłce z tego przycisku licznik odświeża się w otwartym oknie. */
function pokazKolejkeWKoncie(pole) {
  const ile = pole.querySelector('#ile-w-kolejce');
  const wyslij = pole.querySelector('#btn-wyslij-teraz');
  if (!ile || !wyslij) return;
  ile.textContent = stan.bezPamieci ? 'pamięć przeglądarki nie odpowiada' : stan.wKolejce;
  wyslij.parentNode.classList.toggle('ukryty', !(stan.wKolejce > 0));
}

/* ------------------------------------------------ D65: kody QR aplikacji GK

   Ten sam przycisk i to samo okno co w aplikacjach hali (STYL-GK §3, hala:
   konto.js → aplikacjeNaTelefon): aplikacje osoby z kodem QR, „🖨 Drukuj kod”
   przy aplikacji i „🖨 Drukuj wszystkie”. Listę daje Panel Zarządczy GK (hub,
   GK-KONTA.md §3.6) przez program — tylko konto z Panelu (zrodlo 'gk'). Kody
   rysuje serwer programu (qr_svg), więc okno działa bez biblioteki QR.     */
function naKomputerze() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(min-width:821px)').matches;
}
function napisKodowQR() {
  return 'Kody QR aplikacji';     // jedna nazwa na telefonie i komputerze, jak w hali (przegląd 2026-11-27)
}
function maKodyQR() { return !!stan.uz && stan.uz.zrodlo === 'gk'; }

/* Arkusz A4 do druku — ten sam układ co w hali (konto.js → arkuszKodow). */
function arkuszKodowQR(lista) {
  const karty = (lista || []).filter(a => a && a.qr).map(a => `<section class="karta">
      <div class="qr">${a.qr}</div>
      <div class="opis"><h2>${escHtml(a.nazwa)}</h2>
        <p>Zeskanuj aparatem telefonu, otwórz stronę i dodaj ją do ekranu głównego.</p>
        ${a.opis ? `<p>${escHtml(a.opis)}</p>` : ''}
        ${!a.adres && a.siec ? '<p class="uwaga">Działa tylko w firmowym wifi.</p>' : ''}
        ${/^https:\/\/[^/]+\.github\.io\//.test(a.adres || '') ? ''
          : '<p class="uwaga">Adres tymczasowy — po ponownym uruchomieniu programu wydrukuj ten kod jeszcze raz.</p>'}
        <p class="adres">${escHtml(a.adres || a.siec)}</p></div></section>`).join('');
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Kody QR aplikacji GK</title><style>
      @page { size: A4; margin: 12mm; }
      body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #111; background: #fff; }
      .arkusz { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
      .karta { display: grid; grid-template-rows: auto 1fr; justify-items: center; gap: 3mm; padding: 5mm; border: .3mm dashed #888;
               break-inside: avoid; page-break-inside: avoid; text-align: center; }
      .qr svg { display: block; width: 55mm; height: 55mm; }
      h2 { margin: 0 0 2mm; font-size: 16pt; }
      p { margin: 0 0 1.5mm; font-size: 9pt; line-height: 1.3; }
      .uwaga { font-weight: 700; }
      .adres { font-family: Consolas, monospace; font-size: 7.5pt; overflow-wrap: anywhere; color: #444; }
    </style></head><body><div class="arkusz">${karty}</div></body></html>`;
}

/* Druk arkusza w ukrytej ramce (jak w hali) — bez własnego CSS druku programu. */
function drukujArkuszQR(html) {
  const ramka = document.createElement('iframe');
  ramka.setAttribute('aria-hidden', 'true');
  ramka.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  const sprzatnij = () => setTimeout(() => ramka.remove(), 1000);
  ramka.onload = () => {
    const w = ramka.contentWindow;
    w.addEventListener('afterprint', sprzatnij);
    w.focus();
    w.print();
    setTimeout(() => { if (ramka.isConnected) ramka.remove(); }, 120000);
  };
  ramka.srcdoc = html;
  document.body.appendChild(ramka);
}

function oknoKodowAplikacji() {
  let lista = [];
  okno({
    tytul: 'Kody QR aplikacji',
    konto: true,
    tresc: `<p class="konto-drobne">Zeskanuj kod aparatem telefonu, otwórz stronę i dodaj ją do ekranu
        głównego. Aplikacje hali, Panel Zarządczy SP i GK Flota — konto GK (imię i nazwisko i hasło);
        inne logowanie jest opisane przy aplikacji.</p>
      <div class="kody-aplikacji" id="kody-aplikacji"><p class="konto-drobne">Wczytuję…</p></div>`,
    // Jak w każdym oknie GK (2026-10-16): drugorzędny „Zamknij” obrysowany po lewej,
    // główne działanie (grafit) po prawej — „Zamknij” nigdy nie jest wypełnione.
    przyciski: [
      { napis: 'Zamknij', klik: z => z() },
      { napis: 'Drukuj wszystkie', ikona: 'drukuj', klasa: 'glowny ukryty', klik: () => drukujArkuszQR(arkuszKodowQR(lista)) },
    ],
    poOtwarciu: async pole => {
      const el = pole.querySelector('#kody-aplikacji');
      try {
        lista = (await API.get('/api/aplikacje-gk')).aplikacje || [];
      } catch (e) {
        if (el.isConnected) el.innerHTML = `<p class="blad-ustawienia">${escHtml(poLudzku(e))}</p>`;
        return;
      }
      if (!el.isConnected) return;               // okno zamknięte w trakcie
      el.innerHTML = lista.map((a, i) => `<figure class="kod-aplikacji">
          ${a.qr ? `<div class="kod-aplikacji-qr">${a.qr}</div>`
                 : `<div class="kod-aplikacji-qr brak">${a.komputer ? GKIkony.html('komputer', 36) : '—'}</div>`}
          <figcaption><b>${escHtml(a.nazwa)}</b>
            ${a.adres || a.siec ? `<a href="${escHtml(a.adres || a.siec)}" target="_blank" rel="noopener">${escHtml(a.adres || a.siec)}</a>` : ''}
            ${!a.adres && a.siec ? '<span class="konto-drobne">Tylko w firmowym wifi.</span>' : ''}
            ${a.opis ? `<span class="konto-drobne">${escHtml(a.opis)}</span>` : ''}
            ${a.qr ? `<button type="button" data-drukuj="${i}">${ikonka('drukuj')}Drukuj kod</button>` : ''}</figcaption></figure>`).join('')
        || '<p class="konto-drobne">To konto nie ma aplikacji na telefon.</p>';
      el.querySelectorAll('[data-drukuj]').forEach(b =>
        b.onclick = () => drukujArkuszQR(arkuszKodowQR([lista[+b.dataset.drukuj]])));
      const wszystkie = [...document.querySelectorAll('#okno-stopka button')]
        .find(b => b.textContent === 'Drukuj wszystkie');
      if (wszystkie && lista.some(a => a.qr)) wszystkie.classList.remove('ukryty');
    },
  });
}

/* ------------------------------------------------ D65: pasek połączenia

   Kropka w nagłówku zostaje, ale jej podpowiedź (title) jest na telefonie
   niewidoczna. Pod nagłówkiem pasek z tekstem — te same słowa i odmiana co
   w aplikacjach hali (hala.js → Hala.pasekPolaczenia). Przy „wszystko
   wysłane” go nie ma. Dotknięcie → Moje konto (lista „Nie wysłane”).      */
/* „telefonie” / „urządzeniu” — STYL-GK §6: na komputerze nie piszemy „telefon”.
   Jedno miejsce dla paska, kropki, dymków i pytań (2026-10-16, jak GK Trasy). */
function slowoUrzadzenia(przypadek, komputer) {
  const k = komputer === undefined ? naKomputerze() : komputer;
  if (przypadek === 'dopelniacz') return k ? 'tego urządzenia' : 'telefonu';
  if (przypadek === 'miejscownik') return k ? 'tym urządzeniu' : 'tym telefonie';
  return k ? 'urządzeniu' : 'telefonie';
}

/* Ile zdjęć leży w zapisach czekających na wysłanie (paczka przeglądu: pary kadr+obraz, usterka: lista
   obrazów). Tylko liczymy — format kolejki się nie zmienia. */
function liczbaZdjec(zapisy) {
  let n = 0;
  for (const o of zapisy || []) if (o && Array.isArray(o.zdjecia)) n += o.zdjecia.length;
  return n;
}

function opisZdjecWKolejce(n) {
  return `${n} ${odmiana(n, 'zdjęcie czeka', 'zdjęcia czekają', 'zdjęć czeka')} na wysłanie`;
}

/* Podpowiedź kropki w nagłówku — te same słowa i odmiana co pasek (R5 2026-10-16;
   dawniej „telefon” także na komputerze). Ta sama funkcja w GK Trasy. Etap 3: dopisek o zdjęciach. */
function tytulKropkiSieci({ online, wKolejce, odrzucone, bezPamieci, komputer, zdjecia }) {
  const n = wKolejce || 0;
  const wTym = zdjecia ? ` (w tym ${zdjecia} ${odmiana(zdjecia, 'zdjęcie', 'zdjęcia', 'zdjęć')})` : '';
  if (bezPamieci) return `Pamięć ${slowoUrzadzenia('dopelniacz', komputer)} nie odpowiada — dotknij kropki`;
  if (odrzucone) {
    return `${odrzucone} ${odmiana(odrzucone, 'zapis nie przeszedł', 'zapisy nie przeszły',
      'zapisów nie przeszło')} — dotknij kropki`;
  }
  if (!online) {
    return n ? `Brak sieci — ${n} ${odmiana(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie${wTym}`
      : `Brak sieci — zapisy zostają w ${slowoUrzadzenia('', komputer)}`;
  }
  return n ? `${n} ${odmiana(n, 'zapis', 'zapisy', 'zapisów')} w wysyłce${wTym}` : 'Połączono';
}

function tekstPaskaPolaczenia({ online, wKolejce, odrzucone, komputer, serwer, bezPolaczenia, zdjecia }) {
  const n = wKolejce || 0;
  const wTym = zdjecia ? ` (w tym ${zdjecia} ${odmiana(zdjecia, 'zdjęcie', 'zdjęcia', 'zdjęć')})` : '';
  const czeka = `${n} ${odmiana(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie${wTym}`;
  const czesci = [];
  let klasa = 'ok';
  if (bezPolaczenia) {
    // D78: zalogowano hasłem bez sieci — wyraźna wstęga: nic nie idzie do programu, zapisy czekają w telefonie.
    klasa = 'offline';
    czesci.push(`Tryb bez połączenia — ${n ? czeka : `zapisy zostają w ${slowoUrzadzenia('', komputer)}`} · wyślą się po powrocie sieci`);
  } else if (!online) {
    klasa = 'offline';
    czesci.push(`Brak sieci — ${n ? czeka : `zapisy zostają w ${slowoUrzadzenia('', komputer)}`}`);
  } else if (serwer === false) {
    // Sieć jest, programu w biurze nie ma (restart komputera, tunel) — jak hala „brak-huba”.
    klasa = 'brak-serwera';
    czesci.push(`Brak połączenia z serwerem${n ? ` — ${czeka}` : ''}`);
  } else if (n) {
    klasa = 'kolejka';
    czesci.push(`Wysyłanie: ${n}${wTym}`);
  }
  if (odrzucone) { klasa = 'odrzucone'; czesci.push(`Nie wysłane: ${odrzucone} — dotknij`); }
  return { klasa, tekst: czesci.join(' · ') };
}
function odswiezPasekPolaczenia() {
  const el = document.getElementById('pasek-polaczenia');
  if (!el) return;
  const p = tekstPaskaPolaczenia({ online: stan.online, wKolejce: stan.wKolejce,
    odrzucone: stan.odrzucone, komputer: naKomputerze(), serwer: !stan.bezSerwera, bezPolaczenia: !!stan.trybOffline,
    zdjecia: stan.zdjecWKolejce });
  el.className = 'pasek-polaczenia ' + p.klasa;
  // T-54 (właściciel 2026-12-07, jak GK Trasy): „Brak sieci” i „Tryb bez połączenia” (klasa offline) mają przed tekstem znak
  // ostrzeżenia, a w style.css tło ostrzeżenia. Tekst i pozostałe stany paska bez zmian.
  if (p.klasa === 'offline' && p.tekst) el.innerHTML = ikonka('ostrzezenie', 20) + escHtml(p.tekst);
  else el.textContent = p.tekst;
  // 10.12.2026: zwykłą kolejkę („Wysyłanie: N”) pokazuje żółty pasek „czeka na wysłanie” z „Wyślij” — dwa paski o tym samym
  // byłyby szumem. Brak sieci, brak serwera i odrzucone zostają na tym pasku jak dotąd.
  const zoltyPasek = !!document.getElementById('pasek-czeka') && !!stan.uz;
  el.hidden = !p.tekst || (p.klasa === 'kolejka' && zoltyPasek);
  odswiezBanerDzwieku();
}

/* „Personalizacja” (decyzja właściciela 10.12.2026 wieczór: „Administrację zmień na Ustawienia i przenieś tam Konto, w miejscu
   Konta zrób Personalizację”). Przycisk w nagłówku (paleta, podpis „Personalizacja”) otwiera okno TYLKO z wyglądem: karty
   „Motywy firmowe”, Jak w systemie / Jasny / Ciemny i wielkość tekstu — na telefonie i komputerze to samo, każda rola. NIC
   o koncie: osoba, rola, Zmień hasło, Wyloguj, zapisy czekające i Kody QR aplikacji są w Ustawienia → Moje konto
   (sekcjaMojegoKonta niżej, administracja.js). Powiadomienia i dźwięki — okno pod dzwonkiem (oknoPowiadomien). */
function oknoPersonalizacji() {
  okno({
    tytul: 'Personalizacja',
    konto: true,
    tresc: wyborPersonalizacji(),
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => podepnijPersonalizacje(pole),
  });
}

/* Karty „Motywy firmowe” (miniatura logo — tylko tutaj, nazwa, plakietka „aktualny” / „historyczny”; ten sam wzór i klasy
   co w Panelu Zarządczym GK i Panelu SP, wygląd w gk-motywy.css), pod nimi tryb i wielkość tekstu. Wybór zapisuje się od razu
   (Personalizacja.ustaw), okno przerysowuje swoją część. */
function wyborPersonalizacji() {
  const o = Personalizacja.obecne();
  const pigulki = (pole, lista, wybrany) => lista.map(([kod, nazwa]) => `<button type="button" data-personalizacja="${pole}"
    data-wartosc="${escHtml(kod)}" aria-pressed="${wybrany === kod}">${escHtml(nazwa)}</button>`).join('');
  const karta = m => `<button type="button" class="gk-motyw-karta" data-personalizacja="motyw" data-wartosc="${escHtml(m.kod)}"
    aria-pressed="${o.motyw === m.kod}"><span class="gk-motyw-logo" style="background:${escHtml(m.plytka)}" aria-hidden="true"><img
    src="${escHtml(m.logo)}?v=${typeof WERSJA_SKRYPTU === 'string' ? WERSJA_SKRYPTU : ''}" alt=""></span><span class="gk-motyw-nazwa">${escHtml(m.nazwa)}</span><span
    class="gk-motyw-stan ${m.stan === 'aktualny' ? 'aktualny' : ''}">${escHtml(m.stan)}</span></button>`;
  return `<div class="wybor-personalizacji">
    <p class="konto-podtytul" id="wyglad-motyw">Motywy firmowe</p>
    <div class="gk-motywy-karty" role="group" aria-labelledby="wyglad-motyw">${MOTYWY_GK.MOTYWY.map(karta).join('')}</div>
    <p class="konto-podtytul" id="wyglad-tryb">Tryb</p>
    <div class="wybor-wygladu" role="group" aria-labelledby="wyglad-tryb">${pigulki('tryb', MOTYWY_GK.TRYBY, o.tryb)}</div>
    <p class="konto-podtytul" id="wyglad-tekst">Wielkość tekstu</p>
    <div class="wybor-wygladu" role="group" aria-labelledby="wyglad-tekst">${pigulki('tekst', MOTYWY_GK.TEKSTY,
      // Telefon (jak hala, recenzja 11.12): „Mniejszy” schowany (style.css), a zapisany na komputerze działa i świeci jak „Zwykły”.
      !naKomputerze() && o.tekst === 'mniejszy' ? 'zwykly' : o.tekst)}</div>
    <p class="konto-drobne">Motyw zmienia tylko kolory, logo zostaje. Zapisane na Twoim koncie — to samo na każdym urządzeniu.</p></div>`;
}

/* Tytuł ekranu w nagłówku: długi (karta przeglądu „WZ 1000A · grudzień 2026”) dostaje klasę .dlugi — na telefonie 14 px,
   żeby zmieścił się w dwóch wierszach bez wielokropka (style.css, „tytuł ekranu czytelny w całości od 320 px”). Tytuł ustawia
   kilka miejsc (pokazEkran, karta auta, przegląd, usterka) — obserwator łapie wszystkie bez zmiany każdego z nich. */
function dopasujTytul() {
  const t = document.getElementById('tytul-ekranu');
  if (!t) return;
  const ustaw = () => t.classList.toggle('dlugi', t.textContent.trim().length > 16);
  ustaw();
  if (typeof MutationObserver === 'function') new MutationObserver(ustaw).observe(t, { childList: true, characterData: true, subtree: true });
}

function podepnijPersonalizacje(pole) {
  const miejsce = pole.querySelector('.wybor-personalizacji');
  if (!miejsce) return;
  miejsce.querySelectorAll('[data-personalizacja]').forEach(b => b.onclick = () => {
    const rodzaj = b.dataset.personalizacja;
    Personalizacja.ustaw({ [rodzaj]: b.dataset.wartosc });
    const nowe = document.createElement('div');
    nowe.innerHTML = wyborPersonalizacji();
    miejsce.replaceWith(nowe.firstElementChild);
    podepnijPersonalizacje(pole);
    const ten = pole.querySelector(`.wybor-personalizacji [data-personalizacja="${rodzaj}"][data-wartosc="${b.dataset.wartosc}"]`);
    if (ten) ten.focus();
  });
}

/* Ustawienia → Moje konto (każda rola; kierowca ma w Ustawieniach tylko to) — karta jak w hali, Panelu i GK Trasy (STYL-GK §3):
   kto (imię, rola, aplikacja); pozycje pełnej szerokości z obrysem, ikoną i napisem do lewej, jedna pod drugą — Dane w tym
   urządzeniu (czeka, nie wysłane, zapisy bez połączenia — to samo okno co z kropki połączenia), Moje uprawnienia (biuro bez
   administratora — okno otworzRole, jak w Trasach), Kody QR aplikacji (konto z Panelu); NA DOLE rząd [Zmień hasło (obrys)]
   [Wyloguj (ciemny)], równe, na ≤ 340 px jeden pod drugim (style.css → .mk-dol). Konto z Panelu SP — zdanie, gdzie zmienić hasło.
   Zapisów czekających karta nie powtarza — pokazuje je żółty pasek z „Wyślij” (recenzja końcowa 11.12, R2). */
function sekcjaMojegoKonta(el) {
  const przyciskWyloguj = `<button type="button" class="glowny" id="mk-wyloguj">${ikonka('wyloguj')}Wyloguj</button>`;
  el.innerHTML = `<div class="karta moje-konto">
      <p class="konto-kto"><b>${escHtml(stan.uz.imie)}</b><span>${escHtml(etykietaRoli(stan.uz))}</span><span class="konto-program">GK Flota</span></p>
      <button type="button" class="mk-pozycja" id="mk-dane">${ikonka('dane')}Dane w ${escHtml(slowoUrzadzenia('miejscownik'))}</button>
      ${jestBiuro() && !jestAdministratorem() ? `<button type="button" class="mk-pozycja" id="mk-role">${ikonka('zamek')}Moje uprawnienia</button>` : ''}
      ${maKodyQR() ? `<button type="button" class="mk-pozycja" id="mk-kody">${ikonka('kody')}${napisKodowQR()}</button>` : ''}
      ${stan.uz.zrodlo === 'trasex'
        ? `<p class="konto-drobne">Twoje konto prowadzi Panel Zarządczy SP — tam zmieniasz hasło.
             Nowe zadziała tutaj samo po kilku minutach.</p>
           <div class="przyciski-konta mk-dol">${przyciskWyloguj}</div>`
        : trescZmianyHasla(przyciskWyloguj)}
    </div>`;
  el.querySelector('#mk-dane').onclick = oknoDanychUrzadzenia;
  const kody = el.querySelector('#mk-kody');
  if (kody) kody.onclick = oknoKodowAplikacji;
  const role = el.querySelector('#mk-role');
  if (role) role.onclick = () => otworzRole(null).catch(e => komunikat(poLudzku(e), 'blad'));
  el.querySelector('#mk-wyloguj').onclick = () => wyloguj();
  if (stan.uz.zrodlo !== 'trasex') podepnijZmianeHasla(el);
}

/* Instrukcja jest zwykłą stroną z web/ (instrukcja.html) — jak w GK Trasy: działa też z GitHub Pages i bez zasięgu (sw.js). */
function otworzInstrukcje() {
  window.open(`instrukcja.html?v=${typeof WERSJA_SKRYPTU === 'string' ? WERSJA_SKRYPTU : ''}`, '_blank', 'noopener');
}

/* Okno pod dzwonkiem (decyzja właściciela 10.12.2026): u góry lista powiadomień tej osoby (program w biurze, 14 dni; bez
   sieci — ostatnia kopia z urządzenia), na dole ustawienia: powiadomienia także przy zamkniętej aplikacji
   (rysujPowiadomienia) i dźwięki (poleDzwieku). Dotknięcie powiadomienia otwiera jego ekran (to samo „ekran” co push). */
function oknoPowiadomien() {
  okno({
    tytul: 'Powiadomienia',
    konto: true,
    tresc: `
      <div class="lista-powiadomien" id="lista-powiadomien"><p class="konto-drobne">Wczytuję…</p></div>
      <fieldset><legend>Ustawienia</legend>
        <p class="konto-drobne">${escHtml(opisPowiadomien())}</p>
        <div id="push-konto" class="konto-push"><p class="konto-drobne">Sprawdzam…</p></div>
        ${poleDzwieku()}
      </fieldset>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      rysujPowiadomienia(pole.querySelector('#push-konto'));
      podepnijDzwiek(pole);
      return rysujListePowiadomien(pole.querySelector('#lista-powiadomien'));
    },
  });
}

const PAMIEC_POWIADOMIEN = 'powiadomienia-lista';   // Kolejka (IndexedDB) — kopia listy na drogę bez sieci
function czasPowiadomienia(czas) {
  const s = String(czas || '');
  return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s) ? `${polskaData(s)} ${samaGodzina(s.replace('T', ' '))}` : s;
}
async function rysujListePowiadomien(el) {
  if (!el) return;
  let lista = null;
  let zKopii = false;
  try {
    const w = await API.get('/api/powiadomienia');
    lista = (w && w.powiadomienia) || [];
    Kolejka.zapamietaj(PAMIEC_POWIADOMIEN + ':' + stan.uz.id, lista).catch(() => {});
  } catch (e) {
    lista = await Kolejka.przypomnij(PAMIEC_POWIADOMIEN + ':' + stan.uz.id).catch(() => null);
    zKopii = true;
  }
  if (!el.isConnected) return;
  oznaczPowiadomieniaWidziane(lista || []);
  if (!lista || !lista.length) {
    el.innerHTML = `<p class="konto-drobne pusto-powiadomien">${zKopii && !lista ? 'Brak połączenia — listy powiadomień nie ma jeszcze w tym urządzeniu.'
      : 'Brak powiadomień z ostatnich 14 dni.'}</p>`;
    return;
  }
  el.innerHTML = (zKopii ? '<p class="konto-drobne">Brak połączenia — lista z ostatniego odświeżenia.</p>' : '')
    + `<ul class="powiadomienia">${lista.map((p, i) => `<li><button type="button" class="powiadomienie${p.pilne ? ' pilne' : ''}" data-nr="${i}"${ekranDozwolony(p.ekran) ? '' : ' disabled'}>
        ${p.pilne ? ikonka('ostrzezenie') : ikonka('alerty')}<span class="powiadomienie-tresc"><b>${escHtml(p.tytul || 'Powiadomienie')}</b>
        ${p.tresc ? `<span>${escHtml(p.tresc)}</span>` : ''}<span class="powiadomienie-czas">${escHtml(czasPowiadomienia(p.czas))}</span></span></button></li>`).join('')}</ul>`;
  el.querySelectorAll('[data-nr]').forEach(b => b.onclick = () => {
    const p = lista[+b.dataset.nr];
    if (!p || !ekranDozwolony(p.ekran)) return;
    zamknijOkno();
    pokazEkran(p.ekran);
  });
}

/* Kropka „nowe” na dzwonku: najwyższy numer powiadomienia, które ta osoba już widziała w oknie (nowy klucz
   „gk-flota.powiadomienia-widziane.<id>”). Nowe zdarzenie w otwartej aplikacji (sprawdzZdarzenia) zapala ją od razu. */
function kluczWidzianych() { return 'powiadomienia-widziane.' + (stan.uz ? stan.uz.id : 0); }
function oznaczPowiadomieniaWidziane(lista) {
  const max = (lista || []).reduce((m, p) => Math.max(m, Number(p.id) || 0), 0);
  if (max > (Number(przypomnijSobie(kluczWidzianych())) || 0)) pamietaj(kluczWidzianych(), String(max));
  pokazNoweNaDzwonku(false);
}
function pokazNoweNaDzwonku(sa) {
  const b = document.getElementById('btn-dzwonek');
  if (b) b.classList.toggle('ma-nowe', !!sa);
}
async function sprawdzNowePowiadomienia() {
  if (!stan.uz || !stan.token) return;
  try {
    const w = await API.get('/api/powiadomienia');
    const lista = (w && w.powiadomienia) || [];
    const widziane = Number(przypomnijSobie(kluczWidzianych())) || 0;
    pokazNoweNaDzwonku(lista.some(p => (Number(p.id) || 0) > widziane));
  } catch (e) { /* bez programu — kropka zostaje, jaka była */ }
}

/* „Dane w tym urządzeniu” (10.12.2026: osobne okno zamiast sekcji w koncie). Otwiera je kropka połączenia, pasek
   połączenia i tekst żółtego paska „czeka na wysłanie”. Ta sama treść i te same przyciski co dawniej w Moim koncie. */
function oknoDanychUrzadzenia() {
  okno({
    tytul: 'Dane w tym urządzeniu',
    konto: true,
    tresc: `
      <p class="konto-drobne" id="stan-polaczenia-opis">${escHtml(tytulKropkiSieci({ online: stan.online, wKolejce: stan.wKolejce,
        odrzucone: stan.odrzucone, bezPamieci: stan.bezPamieci, komputer: naKomputerze(), zdjecia: stan.zdjecWKolejce }))}</p>
      ${jestBiuro() ? `<p class="konto-drobne">Gdy program w biurze nie odpowiada (np. trwa aktualizacja serwera), zatwierdzenie
          i zwrot przeglądu, zmiany usterek, auta, kierowcy i terminu czekają w tym komputerze, a po powrocie połączenia wysyłają
          się same. Nowych aut, terminów i przeglądów oraz zmian w Ustawieniach to nie dotyczy — tych bez programu nie zapiszesz.
          Niezapisany formularz wraca po odświeżeniu strony (aplikacja zapyta, czy go przywrócić).</p>
        <div class="przyciski-konta">
          <button type="button" id="btn-zapis-bez-polaczenia" aria-pressed="${kolejkowanieBiuraWlaczone()}">${napisZapisuBezPolaczenia()}</button>
        </div>` : ''}
      <p class="konto-drobne">Czeka na wysłanie: <span id="ile-w-kolejce">…</span></p>
      <p class="konto-drobne ${stan.obceWKolejce ? '' : 'ukryty'}" id="obce-w-kolejce"></p>
      <div id="odrzucone-zapisy"></div>
      <p class="konto-drobne">${escHtml(trybOffline().wyjasnienie)}</p>
      <div class="ukryty"><button type="button" id="btn-wyslij-teraz">Wyślij teraz</button></div>
      ${stopkaWersji()}
      ${stempelWersji()}`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      const bezPolaczenia = pole.querySelector('#btn-zapis-bez-polaczenia');
      if (bezPolaczenia) bezPolaczenia.onclick = async () => {
        // Wyłączenie wraca do komunikatu „nie zapisano” przy braku programu. Przy niepustej kolejce biura nie pozwalamy wyłączyć:
        // nowe zapisy szłyby bezpośrednio, a starsze z kolejki mogłyby je później nadpisać.
        if (kolejkowanieBiuraWlaczone()) {
          const czekajace = (await zapisyBiuraOsoby().catch(() => [])).length;
          if (czekajace) {
            komunikat('Najpierw zaległe zmiany muszą dojść do programu (czeka: ' + czekajace + '). Wyłączysz tę opcję, gdy kolejka będzie pusta.', 'uwaga');
            return;
          }
          pamietaj(USTAWIENIE_ZAPISU_BEZ_POLACZENIA, '0');
        } else zapomnijKlucz(USTAWIENIE_ZAPISU_BEZ_POLACZENIA);
        bezPolaczenia.innerHTML = napisZapisuBezPolaczenia();
        bezPolaczenia.setAttribute('aria-pressed', String(kolejkowanieBiuraWlaczone()));
      };
      pokazKolejkeWKoncie(pole);
      if (stan.obceWKolejce) {
        pole.querySelector('#obce-w-kolejce').innerHTML =
          `${ikonka('ostrzezenie')}Dodatkowo <b>${stan.obceWKolejce}</b> ${odmiana(stan.obceWKolejce,
            'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na inną osobę,
           która pracowała na tym urządzeniu. Wyślą się, gdy ta osoba się tu zaloguje —
           nie kasuj danych aplikacji, bo przepadną.`;
      }
      rysujOdrzucone(pole.querySelector('#odrzucone-zapisy'));
      pole.querySelector('#btn-wyslij-teraz').onclick = async () => {
        await synchronizuj(false);
        pokazKolejkeWKoncie(pole);
      };
      const odswiez = pole.querySelector('#btn-odswiez-program');
      if (odswiez) odswiez.onclick = odswiezProgram;
    },
  });
}

/* Żółty pasek u góry (10.12.2026): „N zapisów czeka na wysłanie” i „Wyślij” — tylko gdy coś czeka (przy zerze go nie
   ma). Liczy zapisy tej osoby z kolejki telefonu, zapisy biura czekające w komputerze i zapisy innej osoby z tego
   urządzenia (te wyślą się dopiero po jej zalogowaniu — „Wyślij” wysyła własne). */
function tekstPaskaCzeka(moje, obce) {
  if (!(moje > 0) && !(obce > 0)) return '';
  const czesci = [];
  if (moje > 0) czesci.push(`${moje} ${odmiana(moje, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie`);
  if (obce > 0) {
    czesci.push(moje > 0 ? `i ${obce} ${odmiana(obce, 'zapis innej osoby', 'zapisy innej osoby', 'zapisów innej osoby')}`
      : `${obce} ${odmiana(obce, 'zapis innej osoby czeka', 'zapisy innej osoby czekają', 'zapisów innej osoby czeka')} na wysłanie`);
  }
  return czesci.join(' ');
}
function odswiezPasekCzeka() {
  const pasek = document.getElementById('pasek-czeka');
  if (!pasek) return;
  const moje = (stan.uz ? (stan.wKolejce || 0) + (zapisyBiura.ile || 0) : 0);
  const obce = stan.uz ? (stan.obceWKolejce || 0) : 0;
  const tekst = tekstPaskaCzeka(moje, obce);
  pasek.hidden = !tekst;
  const t = document.getElementById('pasek-czeka-tekst');
  if (t) t.innerHTML = tekst ? ikonka('klepsydra', 20) + escHtml(tekst) : '';
  const w = document.getElementById('pasek-czeka-wyslij');
  if (w) w.hidden = !(moje > 0);
}
async function wyslijZPaskaCzeka() {
  const w = document.getElementById('pasek-czeka-wyslij');
  if (w) w.disabled = true;
  try {
    await wyslijZapisyBiura();
    await synchronizuj(false);
  } finally {
    if (w) w.disabled = false;
    odswiezPasekCzeka();
  }
}

/* Wersja w menu bocznym (10.12.2026): mały szary napis na samym dole; pełna wersja techniczna w podpowiedzi. */
function wpiszWersjeWMenu() {
  const el = document.getElementById('menu-wersja');
  if (!el || !stan.uz) return;
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : stan.uz.wersja;
  el.textContent = 'wersja ' + wersjaDlaLudzi(skrypt);
  el.title = `program ${stan.uz.wersja || '?'} · aplikacja ${skrypt}`;
}

/* Dźwięk w Moim koncie → Powiadomienia (2026-10-16, ten sam układ w GK Trasy):
   zdanie, przełącznik „Dźwięk powiadomień: włączony/wyłączony” (aria-pressed)
   i „Sprawdź dźwięki” — info → pilne → awaria, żeby człowiek usłyszał, czym
   różni się zwykła wiadomość od pilnej, zanim zadzwoni naprawdę. */
function poleDzwieku() {
  // D6 (decyzja 8.12, jak w GK Trasy — T-56): dopóki dźwięk naprawdę czeka na pierwszy gest, pod przełącznikiem stoi
  // jedno zdanie wyjaśnienia; znika samo (odswiezDopisekDzwieku przy dzwonku w nagłówku).
  const dotyk = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return `<p class="konto-drobne">Przy otwartej aplikacji nowe powiadomienie daje dźwięk — w tym urządzeniu.</p>
    <div class="przyciski-konta">
      <button type="button" id="btn-dzwiek" aria-pressed="${Dzwiek.wlaczony()}">${napisDzwieku()}</button>
      <p class="konto-uwaga" id="dzwiek-czeka"${stan.uz && dzwiekCzekaNaGest() ? '' : ' hidden'}>${
        dotyk ? 'Dźwięk ruszy po pierwszym dotknięciu ekranu.' : 'Dźwięk ruszy po pierwszym kliknięciu.'}</p>
      <button type="button" id="btn-sprawdz-dzwieki">${ikonka('glos')}Sprawdź dźwięki</button>
    </div>`;
}
function odswiezDopisekDzwieku() {
  const dopisek = document.getElementById('dzwiek-czeka');
  if (dopisek) dopisek.hidden = !(stan.uz && dzwiekCzekaNaGest());
}
/* D6 (decyzja właściciela 8.12, ten sam zapis w GK Trasy): zdanie „Dźwięk ruszy po pierwszym dotknięciu” tylko wtedy, gdy dźwięk
   NAPRAWDĘ czeka na gest — strona nie dostała jeszcze żadnego dotknięcia ani kliknięcia (navigator.userActivation). Po pierwszym
   geście przeglądarka wpuszcza dźwięk sama (AudioContext.resume() kończy się chwilę później), a zdanie stałoby pod „Dźwięk
   powiadomień: włączony”, choć dźwięk już działa. Przeglądarka bez userActivation — sam stan AudioContext. */
function dzwiekCzekaNaGest() {
  const g = window.GKDzwieki;
  if (!Dzwiek.wlaczony() || !g || typeof g.gotowy !== 'function' || g.gotowy()) return false;
  const aktywacja = typeof navigator !== 'undefined' ? navigator.userActivation : null;
  return !(aktywacja && aktywacja.hasBeenActive);
}
function napisZapisuBezPolaczenia() {
  return ikonka('zapisz') + (kolejkowanieBiuraWlaczone() ? 'Zapisy bez połączenia: włączone' : 'Zapisy bez połączenia: wyłączone');
}
function napisDzwieku() {
  return Dzwiek.wlaczony() ? ikonka('alerty') + 'Dźwięk powiadomień: włączony'
    : ikonka('dzwonek-wyl') + 'Dźwięk powiadomień: wyłączony';
}
const PROBA_DZWIEKOW = [['info', 0], ['reakcja', 1100], ['pilne', 2300], ['awaria', 4500]];
function podepnijDzwiek(pole) {
  const przelacz = pole.querySelector('#btn-dzwiek');
  const sprawdz = pole.querySelector('#btn-sprawdz-dzwieki');
  if (przelacz) przelacz.onclick = () => {
    Dzwiek.ustaw(!Dzwiek.wlaczony());
    przelacz.innerHTML = napisDzwieku();
    przelacz.setAttribute('aria-pressed', String(Dzwiek.wlaczony()));
    odswiezBanerDzwieku();
    if (Dzwiek.wlaczony()) Dzwiek.zagraj('info');
  };
  if (sprawdz) sprawdz.onclick = () => {
    if (!Dzwiek.wlaczony()) { komunikat('Dźwięk powiadomień jest wyłączony — włącz go obok', 'uwaga'); return; }
    PROBA_DZWIEKOW.forEach(([rodzaj, po]) => setTimeout(() => Dzwiek.zagraj(rodzaj), po));
  };
}

/* Moje konto → „Zmień hasło” (GK-KONTA.md §7, STYL-GK §3): przycisk rozwija formularz (jak w hali).
   Jeden formularz dla każdego konta — z Panelu (D43) i tutejszego (jeden sekret); oba idą do
   /api/zmien-haslo (dawne /api/zmien-pin odpowiada 410 od 2026-11-26). */
function trescZmianyHasla(obok) {
  const wszedzie = stan.uz.d43 || stan.uz.pin_w_panelu;
  // `obok` — przycisk w tym samym rzędzie (Moje konto: Wyloguj obok „Zmień hasło”); zostaje widoczny przy otwartym formularzu.
  return `<div class="przyciski-konta mk-dol" id="zmiany-hasla">
        <button type="button" id="btn-pokaz-haslo">Zmień hasło</button>${obok || ''}
      </div>
      <fieldset id="zmiana-hasla" class="ukryty"><legend>Zmień hasło</legend>
        <p class="konto-drobne">${wszedzie ? 'To hasło działa we wszystkich aplikacjach GK — zmiana tutaj zmienia je wszędzie. ' : ''}Zmiana
          wylogowuje pozostałe urządzenia — to urządzenie zostaje.</p>
        <label>Obecne hasło<input id="zh-stare" type="password" autocomplete="current-password" maxlength="128"></label>
        <label>Nowe hasło (${escHtml(opisNowegoHasla())})<input id="zh-nowe" type="password" autocomplete="new-password" maxlength="128"></label>
        <label>Powtórz nowe hasło<input id="zh-powtorz" type="password" autocomplete="new-password" maxlength="128"></label>
        <p class="blad-ustawienia" id="zh-blad" role="alert"></p>
        <div class="przyciski">
          <button type="button" data-anuluj>Anuluj</button>
          <button type="button" class="glowny" id="btn-zmien-haslo">Zmień hasło</button>
        </div>
      </fieldset>`;
}

/* Nowy token (i znacznik) po zmianie hasła — stare sesje przepadły, także ta. Weryfikator hasła bez sieci (D78):
   nowy, gdy program go dał (konto z Panelu, kierowca), inaczej stary rekord znika (stare hasło nie może otwierać aplikacji). */
function przejmijPoZmianie(w) {
  if (w.token) { stan.token = w.token; pamietaj('token', w.token); }
  if (w.znacznik) Znaczniki.zapamietaj([stan.uz.login, stan.uz.imie], w.znacznik, w.znacznik_do);
  if (gkOffline()) gkOffline().zapamietaj(Kolejka, stan.uz, stan.uz.rola === 'kierowca' ? w.offline : null,
                                          [stan.uz.login, stan.uz.imie]).catch(() => {});
  stan.uz.haslo_startowe = false;
}

function podepnijZmianeHasla(pole) {
  // Chowa się sam przycisk „Zmień hasło” (nie cały rząd — Wyloguj obok zostaje).
  const przyciski = pole.querySelector('#btn-pokaz-haslo');
  const formularz = pole.querySelector('#zmiana-hasla');
  if (!przyciski || !formularz) return;
  const zwin = () => {
    formularz.classList.add('ukryty');
    formularz.querySelectorAll('input').forEach(i => { i.value = ''; });
    formularz.querySelector('.blad-ustawienia').textContent = '';
    przyciski.classList.remove('ukryty');
  };
  przyciski.onclick = () => {
    przyciski.classList.add('ukryty');
    formularz.classList.remove('ukryty');
    formularz.querySelector('input').focus();
  };
  formularz.querySelectorAll('[data-anuluj]').forEach(b => { b.onclick = zwin; });
  const v = id => pole.querySelector(id).value;
  pole.querySelector('#btn-zmien-haslo').onclick = async () => {
    const blad = pole.querySelector('#zh-blad');
    const bledy = bledyHasla({ stare: v('#zh-stare'), nowe: v('#zh-nowe'), powtorz: v('#zh-powtorz'),
                               nazwa: stan.uz.imie, wymagajStarego: true });
    blad.textContent = bledy.join(' ');
    if (bledy.length) return;
    const w = await sprobuj(() => API.post('/api/zmien-haslo', { stare: v('#zh-stare'), nowe: v('#zh-nowe').trim(),
                                                              offline: !!(gkOffline() && gkOffline().mozliwy()),
                                                              urzadzenie: navigator.userAgent.slice(0, 110) }),
      (stan.uz.d43 || stan.uz.pin_w_panelu)
        ? 'Hasło zmienione — działa we wszystkich aplikacjach GK. Inne urządzenia poproszą o nowe hasło.'
        : 'Hasło zmienione — pozostałe urządzenia zostały wylogowane');
    if (!w) return;
    przejmijPoZmianie(w);
    zwin();
  };
}

/* --------------------------------------------------------- powiadomienia */

/* Powiadomienia przy zamkniętej aplikacji (Web Push), wzór: hub GK Panel
   Kierownika. Telefon zapisuje się u serwera push swojej przeglądarki kluczem
   VAPID programu i oddaje programowi adres subskrypcji. Program po zdarzeniu
   wysyła pusty push, a sw.js dociąga treść z /api/push/co-nowego.

   Działa tylko pod https:// (albo na localhost) — przeglądarki nie dają push
   stronie z http://192.168… — a na iPhonie tylko z aplikacją dodaną do ekranu
   początkowego (iOS 16.4+). Tam, gdzie się nie da, mówimy to wprost zamiast
   przełącznika, który nic nie robi.                                         */
const NIEDOSTEPNE_POWIADOMIENIA = 'Niedostępne tutaj: potrzebny adres https:// (tunel albo '
  + 'aplikacja na GitHub Pages), a na iPhonie — aplikacja dodana do ekranu początkowego.';

function bajtyKlucza(t) {
  const b = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - t.length % 4) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

const Powiadomienia = {
  mozliwe() {
    return 'serviceWorker' in navigator && typeof window.PushManager !== 'undefined'
      && typeof window.Notification !== 'undefined' && !!window.isSecureContext;
  },
  async subskrypcja() {
    if (!this.mozliwe()) return null;
    try {
      const rej = await navigator.serviceWorker.getRegistration();
      return rej ? await rej.pushManager.getSubscription() : null;
    } catch (e) { return null; }
  },
  /* 'niedostepne' | 'zablokowane' | 'wlaczone' | 'wylaczone' */
  async stan() {
    if (!this.mozliwe()) return 'niedostepne';
    if (Notification.permission === 'denied') return 'zablokowane';
    return przypomnijSobie('powiadomienia') === '1' && Notification.permission === 'granted'
      && await this.subskrypcja() ? 'wlaczone' : 'wylaczone';
  },
  /* Jedno dotknięcie: zgoda przeglądarki, subskrypcja i zapis w programie. */
  async wlacz() {
    if (!this.mozliwe()) throw new Error(NIEDOSTEPNE_POWIADOMIENIA);
    if (await Notification.requestPermission() !== 'granted') {
      throw new Error('Powiadomienia są zablokowane — zezwól na nie w ustawieniach '
        + 'przeglądarki dla tej strony i spróbuj jeszcze raz.');
    }
    const rej = await navigator.serviceWorker.ready;
    const { klucz } = await API.get('/api/push/klucz');
    const bajty = bajtyKlucza(klucz);
    let sub = await rej.pushManager.getSubscription();
    // Subskrypcja z innym kluczem (np. inny program pod tym adresem) nie
    // przyjmie naszego podpisu — zakładamy ją od nowa.
    const jej = sub && sub.options && sub.options.applicationServerKey
      ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && jej && (jej.length !== bajty.length || jej.some((b, i) => b !== bajty[i]))) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) sub = await rej.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bajty });
    await API.post('/api/push/zapisz', { subskrypcja: sub.toJSON() });
    pamietaj('powiadomienia', '1');
  },
  async wylacz() {
    const sub = await this.subskrypcja();
    if (sub) {
      try { await API.post('/api/push/wypisz', { endpoint: sub.endpoint }); }
      catch (e) { /* bez sieci — program wypisze telefon sam, gdy serwer push odpowie 410 */ }
      await sub.unsubscribe().catch(() => {});
    }
    zapomnijKlucz('powiadomienia');
  },
  /* Po zalogowaniu na telefonie z włączonymi powiadomieniami: subskrypcja
     przechodzi na osobę, która się właśnie zalogowała (wspólny telefon). */
  async odnow() {
    try {
      if (przypomnijSobie('powiadomienia') !== '1' || !this.mozliwe()
          || Notification.permission !== 'granted') return;
      const sub = await this.subskrypcja();
      if (sub) await API.post('/api/push/zapisz', { subskrypcja: sub.toJSON() });
    } catch (e) { /* spróbujemy przy następnym logowaniu */ }
  },
};

/* Co dzwoni — zależy od roli. Człowiek, który wie, po co włącza, nie wyłącza
   powiadomień po pierwszym dniu. */
function opisPowiadomien() {
  return jestBiuro()
    ? 'Auto, które stoi, poważna usterka, przegląd do zatwierdzenia i terminy floty.'
    : 'Przegląd do zrobienia i przypomnienie, zwrócony przegląd, zamknięta usterka.';
}

/* Jeden przycisk w oknie „Moje konto”: Włącz powiadomienia / Włączone + Wyłącz —
   te same stany i słowa co w GK Trasy i w Panelu (STYL-GK §3). Dawniej był tu
   natywny checkbox pod drugim nagłówkiem „Powiadomienia”. */
async function rysujPowiadomienia(pole) {
  if (!pole) return;
  const s = await Powiadomienia.stan();
  pole.innerHTML = s === 'wlaczone'
    ? `<p class="konto-ok">Włączone — także przy zamkniętej aplikacji.</p>
       <button type="button" id="btn-push" data-push="wylacz">Wyłącz</button>`
    : s === 'zablokowane'
      ? `<p class="konto-uwaga">Zablokowane — zezwól na powiadomienia w ustawieniach
           przeglądarki dla tej strony.</p>`
      : s === 'niedostepne'
        ? `<p class="konto-uwaga">${escHtml(NIEDOSTEPNE_POWIADOMIENIA)}</p>`
        : `<button type="button" class="glowny" id="btn-push" data-push="wlacz">Włącz powiadomienia</button>`;
  const b = pole.querySelector('#btn-push');
  if (b) b.onclick = async () => {
    b.disabled = true;
    const wlacz = b.dataset.push === 'wlacz';
    await sprobuj(() => (wlacz ? Powiadomienia.wlacz() : Powiadomienia.wylacz()),
                  wlacz ? 'Powiadomienia włączone' : 'Powiadomienia wyłączone');
    rysujPowiadomienia(pole);
  };
}

/* Ekran wskazany przez powiadomienie: tylko z rejestru i tylko taki, który ta
   rola może otworzyć — inaczej pokazEkran() zostawiłby pusty ekran. */
function ekranDozwolony(nazwa) {
  const ekran = EKRANY[nazwa];
  return !!ekran && !(ekran.tylkoBiuro && !jestBiuro())
    && !(ekran.tylkoAdministrator && !jestAdministratorem());
}

function ekranZAdresu() {
  // Także sama kotwica ekranu (#administracja, #kierowcy, #zaproszenie, #konta, #ustawienia — stare zakładki i linki
  // sprzed Ustawień 10.12): ten sam przebieg, pokazEkran kieruje je do części Ustawień.
  // Własne klucze EKRANY (hasOwnProperty), nie dziedziczone (#constructor, #__proto__).
  const sama = /^#([a-z_]+)$/.exec(location.hash || '');
  const znaleziony = /(?:^#|&)ekran=([a-z_]+)/.exec(location.hash || '')
    || (sama && Object.prototype.hasOwnProperty.call(EKRANY, sama[1]) ? sama : null);
  if (!znaleziony) return '';
  try { history.replaceState(null, '', location.pathname + location.search); }
  catch (e) { /* zostanie w pasku — nic złego */ }
  return znaleziony[1];
}

/* Zapisy, których serwer nie przyjął. Nie kasujemy ich za człowieka —
   pokazujemy, co i dlaczego nie przeszło, i zostawiamy decyzję jemu.        */
async function rysujOdrzucone(pole) {
  const lista = await Kolejka.listaOdrzuconych().catch(() => []);
  if (!lista.length) { pole.innerHTML = ''; return; }

  const opis = (o) => {
    const zdjec = (o.zdjecia || []).length;
    const ze = zdjec ? ` · ${zdjec} ${odmiana(zdjec, 'zdjęcie', 'zdjęcia', 'zdjęć')}` : '';
    if (o.typ === 'przeglad') return `Przegląd za ${escHtml(miesiacSlownie(o.okres))}${ze}`;
    if (o.typ === 'zdjecia') return `Zdjęcia do przeglądu${ze}`;
    if (o.typ === 'przebieg') return `Odczyt licznika ${kilometry(o.km)}`;
    if (o.typ === 'usterka') return 'Zgłoszenie usterki';
    return o.typ;
  };

  pole.innerHTML = `
    <div class="wstega uwaga" style="margin-top:12px">
      <b>${lista.length} ${odmiana(lista.length, 'zapis nie przeszedł', 'zapisy nie przeszły',
        'zapisów nie przeszło')}.</b> Nic nie zostało skasowane — leżą w tym urządzeniu.
      Pokaż to biuru; gdy usuną przyczynę, dotknij „Spróbuj ponownie".
    </div>
    ${lista.map(o => `<div class="karta scisla" style="margin-bottom:8px">
        <div class="male"><b>${escHtml(opis(o))}</b></div>
        <div class="male slaby">${escHtml(o.blad)}</div>
        <div class="male slaby">zapisane ${escHtml(czasLokalny(o.dodano))}</div>
        <div class="przyciski" style="margin-top:8px">
          <button class="maly" data-ponow="${escHtml(o.uuid)}">Spróbuj ponownie</button>
          <button class="maly" data-porzuc="${escHtml(o.uuid)}">Porzuć</button>
        </div>
      </div>`).join('')}`;

  pole.querySelectorAll('[data-ponow]').forEach(b => b.onclick = async () => {
    await Kolejka.ponow(b.dataset.ponow);
    await odswiezStanSieci();
    await rysujOdrzucone(pole);
    synchronizuj(false);
  });
  pole.querySelectorAll('[data-porzuc]').forEach(b => b.onclick = async () => {
    if (!await potwierdz('Porzucić ten zapis?',
      `Zniknie z ${slowoUrzadzenia('dopelniacz')} na dobre. Jeśli były w nim zdjęcia — nie da się ich odzyskać, `
      + 'bo aparat w aplikacji nie zapisuje ich w galerii.', { groznie: true, tak: 'Porzuć' })) return;
    await Kolejka.zapomnijOdrzucona(b.dataset.porzuc);
    await odswiezStanSieci();
    await rysujOdrzucone(pole);
  });
}

/* Konto biura albo administratora z hasłem krótszym niż 8 znaków (w praktyce
   fabryczne „1234” konta admin) — serwer melduje to polem haslo_startowe.
   To JEDYNA reguła, o którą tu pytamy: hasło biura ma min. 8 znaków (D46).
   Od D74 (właściciel 2026-10-16: „nie mają [ograniczeń], jakie hasła i jakie
   piny chcą”) nie ma okna „zmień, bo łatwe”: kierowca z dawnym 4-cyfrowym
   hasłem (PIN-em) nie dostaje żadnego ostrzeżenia — zmieni je w Moim koncie.  */
function oknoStartowegoHasla() {
  if (!jestBiuro()) return;                 // kierowca: bez okna
  okno({
    tytul: 'Ustaw nowe hasło',
    tresc: `<div class="wstega uwaga">Hasło konta „${escHtml(stan.uz.imie || stan.uz.login)}” ma mniej
        niż 8 znaków (np. fabryczne <b>1234</b>). Hasło konta biura ma mieć co najmniej 8 znaków.</div>
      <label>Obecne hasło<input id="sh-stary" type="password"
             inputmode="text" autocomplete="current-password" maxlength="128"></label>
      <label>Nowe hasło <span class="slaby">(${escHtml(opisNowegoHasla())})</span>
        <input id="sh-nowy" type="password" inputmode="text"
               autocomplete="new-password" maxlength="128"></label>
      <label>Powtórz nowe hasło
        <input id="sh-powtorz" type="password" inputmode="text"
               autocomplete="new-password" maxlength="128"></label>`,
    przyciski: [
      { napis: 'Później', klik: z => z() },
      { napis: 'Zmień teraz', klasa: 'glowny', klik: async z => {
        const stary = document.getElementById('sh-stary').value;
        const nowy = document.getElementById('sh-nowy').value;
        if (nowy !== document.getElementById('sh-powtorz').value) {
          return komunikat('Nowe hasła się nie zgadzają', 'blad');
        }
        // 2026-11-26: /api/zmien-haslo (dawne /api/zmien-pin odpowiada 410).
        const w = await sprobuj(() => API.post('/api/zmien-haslo', { stare: stary, nowe: nowy,
                                                                  urzadzenie: navigator.userAgent.slice(0, 110) }),
                                'Hasło zmienione');
        if (!w) return;
        przejmijPoZmianie(w);
        z();
      } },
    ],
  });
}

/* ----------------------------------------------------------------- start */

async function uruchom() {
  stan.poleLogowania = poleSekretu({ ident: document.getElementById('pole-loginu'),
                                     sekret: document.getElementById('pole-sekretu'),
                                     etykieta: document.getElementById('etykieta-sekretu') });
  document.getElementById('form-logowania').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const pole = document.getElementById('blad-logowania');
    pole.textContent = '';
    zajety(true);
    try {
      await zaloguj(f.get('login').trim(), f.get('pin'));
      await wejdzDoAplikacji();
      if (stan.trybOffline) komunikat('Bez sieci — tryb bez połączenia. Zapisy wyślą się same, gdy wróci zasięg.');
    } catch (blad) {
      if (blad && blad.kodBledu === 'do_ustawienia') {
        // Hasło startowe: od razu okno „Ustaw hasło” (D43 §7.4).
        document.getElementById('pole-sekretu').value = '';
        oknoUstawieniaKonta(blad.ustawienie, wejdzDoAplikacji);
      } else {
        // Błąd logowania zostaje POD FORMULARZEM, a nie w toaście: toast gaśnie
        // po pięciu sekundach, a człowiek w tym czasie patrzy na klawiaturę.
        pole.textContent = poLudzku(blad);
        if (blad && blad.kodBledu === 'wymagane_haslo') {
          document.getElementById('pole-sekretu').value = '';
          stan.poleLogowania.odswiez();
          document.getElementById('pole-sekretu').focus();
        }
      }
    } finally {
      zajety(false);
    }
  };

  // D65: ☰ już nie w nagłówku, tylko „Więcej” na dolnym pasku (menuDlaRoli).
  const przyciskMenu = document.getElementById('btn-menu');
  if (przyciskMenu) przyciskMenu.onclick = otworzMenu;
  // 10.12.2026: pasek połączenia, kropka i żółty pasek „czeka na wysłanie” otwierają „Dane w tym urządzeniu” (nie konto).
  document.getElementById('pasek-polaczenia').onclick = oknoDanychUrzadzenia;
  document.getElementById('pasek-czeka-tekst').onclick = oknoDanychUrzadzenia;
  document.getElementById('pasek-czeka-wyslij').onclick = wyslijZPaskaCzeka;
  document.getElementById('zaslona').onclick = zamknijMenu;
  document.getElementById('okno-zamknij').onclick = zamknijZPytaniem;
  document.getElementById('okno-tlo').onclick = e => {
    if (e.target.id === 'okno-tlo') zamknijZPytaniem();
  };
  document.getElementById('btn-personalizacja').onclick = oknoPersonalizacji;
  // Podpowiedź w atrybucie title jest na telefonie niewidzialna, a to właśnie
  // kierowca ma się dowiedzieć, że coś nie przeszło. Kropka musi być klikalna.
  document.getElementById('stan-sieci-btn').onclick = oknoDanychUrzadzenia;
  // Pole „Szukaj” w nagłówku dostarcza pojazdy.js (podepnijSzukajGora); bez tego pliku
  // zostaje nieczynne, ale reszta programu działa.
  if (typeof podepnijSzukajGora === 'function') podepnijSzukajGora();
  document.getElementById('btn-wyloguj').onclick = () => wyloguj();
  // 10.12.2026: Instrukcja (każda rola) i telefon do biura (kierowca) — w menu bocznym.
  document.getElementById('btn-menu-instrukcja').onclick = () => { zamknijMenu(); otworzInstrukcje(); };
  document.getElementById('btn-menu-biuro').onclick = () => {
    const numer = (typeof telefonBiura === 'function' ? telefonBiura() : '').replace(/[^0-9+]/g, '');
    if (numer) location.href = 'tel:' + numer;
  };
  document.querySelectorAll('.menu button[data-ekran]').forEach(b =>
    b.onclick = () => pokazEkran(b.dataset.ekran));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') zamknijZPytaniem(); });

  /* „Jak w telefonie” ma nadążyć, gdy telefon sam przełączy się o zmierzchu
     przy otwartej aplikacji. Obiema metodami, bo starsze Safari nie ma
     addEventListener na wyniku matchMedia. */
  try {
    const czujnik = window.matchMedia('(prefers-color-scheme: dark)');
    if (czujnik.addEventListener) czujnik.addEventListener('change', () => Motyw.zastosuj());
    else if (czujnik.addListener) czujnik.addListener(() => Motyw.zastosuj());
  } catch (e) { /* bez tego motyw po prostu nie zmieni się w locie */ }

  window.addEventListener('online', () => { odswiezStanSieci(); synchronizuj(); });
  window.addEventListener('offline', odswiezStanSieci);
  setInterval(() => { if (navigator.onLine) { synchronizuj(); sprawdzZdarzenia(); } }, 25000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine) { synchronizuj(); sprawdzZdarzenia(); Personalizacja.odswiez().catch(() => {}); }
  });

  if ('serviceWorker' in navigator) {
    /* Aplikacja sama bierze nową wersję. Bez tego poprawka może leżeć na dysku,
       a telefon kierowcy chodzi na starej kopii tygodniami. Worker po instalacji
       przejmuje stronę (skipWaiting + clients.claim w sw.js), przeglądarka
       zgłasza controllerchange, a my przeładowujemy DOKŁADNIE RAZ — strażnik
       'przeladowano' pilnuje, żeby nie wpaść w pętlę odświeżania. */
    let przeladowano = false;
    // Przy PIERWSZEJ instalacji też pada controllerchange, choć nic się nie
    // zmieniło w plikach — przeładowanie byłoby wtedy tylko mignięciem ekranu.
    // NIE stała z chwili startu (jak hala, aktualizacja.js → prowadzona): karta
    // otwarta bez workera (pierwsze wejście, Ctrl+Shift+R) dostaje go przy
    // pierwszym controllerchange i od tej chwili każda następna zmiana to już
    // nowa wersja. Dawniej taka karta nie brała żadnej poprawki do ręcznego odświeżenia.
    let prowadzona = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!prowadzona) { prowadzona = true; return; }
      if (przeladowano) return;
      przeladowano = true;
      czekaNaPrzeladowanie = true;
      const chwila = biezacaChwila();
      if (moznaPrzeladowacTeraz(chwila)) { przeladujGdyWolno(); return; }
      // Otwarte okno albo zaczęty przegląd: nie zabieramy nikomu pracy.
      // Przeładowanie zrobi oznaczOtwarteOkno() / pokazEkran(), gdy skończy.
      // Te same słowa co hala (aktualizacja.js) i GK Trasy.
      komunikat('Jest nowa wersja — odświeży się, gdy skończysz (zamkniesz okno albo wyślesz formularz)');
    });
    // Dotknięte powiadomienie przy otwartej aplikacji: sw.js prosi o ekran.
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data || {};
      if (d.typ === 'otworz' && stan.uz && ekranDozwolony(d.ekran)) pokazEkran(d.ekran);
    });
    navigator.serviceWorker.register('sw.js')
      .then(rejestracja => {
        // Sprawdzenie przy każdym wejściu i raz na godzinę dla telefonu,
        // który potrafi zostać otwarty przez cały dzień w busie.
        rejestracja.update().catch(() => {});
        setInterval(() => rejestracja.update().catch(() => {}), 3600 * 1000);
        // I po powrocie na kartę (telefon wyjęty z kieszeni) — jak w hali.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') rejestracja.update().catch(() => {});
        });
      })
      .catch(() => { /* działa też bez tego, tylko bez trybu offline */ });
  }

  // Personalizacja (10.12.2026 wieczór): motyw firmowy i wielkość tekstu z kopii w urządzeniu, potem tryb (Motyw.zastosuj).
  Personalizacja.zastosuj();
  dopasujTytul();
  // PRZED pierwszym zapytaniem: aplikacja otwarta ze stałego adresu na GitHub
  // Pages musi najpierw dowiedzieć się, gdzie dziś stoi program z danymi.
  await adresDanychGotowy();
  await odswiezStanSieci();

  // Link „Moje auto" z GK Trasy. Kod zdejmujemy z paska adresu OD RAZU, przed
  // wymianą: jest jednorazowy, więc odświeżenie strony albo dodanie jej do
  // ekranu głównego z kodem w adresie dawałoby potem tylko „link wygasł".
  const kodWejscia = kodWejsciaZAdresu();
  let bladWejscia = '';
  if (kodWejscia) {
    try { history.replaceState(null, '', location.pathname + location.search); }
    catch (e) { location.hash = ''; }
    zajety(true);
    try {
      await wejdzKodem(kodWejscia);
      await wejdzDoAplikacji();
      return;
    } catch (blad) {
      // Nieudany link nie wyrzuca kogoś, kto ma w telefonie działającą sesję —
      // idziemy dalej zwykłą drogą, a komunikat pokazujemy tam, gdzie wylądujemy.
      bladWejscia = poLudzku(blad);
    } finally {
      zajety(false);
    }
  }

  if (stan.token) {
    try {
      stan.uz = await API.get('/api/ja');
      await Kolejka.zapamietaj('profil', stan.uz).catch(() => {});
      await wejdzDoAplikacji();
      if (bladWejscia) komunikat(bladWejscia, 'blad');
      return;
    } catch (e) {
      // Rozróżnienie jest tu najważniejsze: gdy serwer odrzucił sesję, API.get
      // już wyczyściło token i trzeba się zalogować. Gdy padła sama sieć —
      // token dalej jest dobry, a kierowca stoi na placu i musi wejść.
      const profil = await Kolejka.przypomnij('profil').catch(() => null);
      if (stan.token && profil) {
        stan.uz = profil;
        await wejdzDoAplikacji();
        komunikat(bladWejscia || `Brak połączenia — pracujesz na danych z ${slowoUrzadzenia('dopelniacz')}`,
          bladWejscia ? 'blad' : '');
        return;
      }
    }
  }
  // D78: tryb bez połączenia przeżywa przeładowanie strony (nowa wersja, telefon zamknął kartę) — do 16 h od hasła.
  if (!stan.token && !bladWejscia) {
    const so = await Kolejka.przypomnij('sesja-offline').catch(() => null);
    const profil = so ? await Kolejka.przypomnij('profil').catch(() => null) : null;
    if (so && profil && String(profil.id) === String(so.id) && Date.parse(so.do) > Date.now()) {
      stan.uz = profil;
      stan.trybOffline = so;
      await wejdzDoAplikacji();
      komunikat('Tryb bez połączenia — zapisy wyślą się po powrocie sieci.');
      return;
    }
    if (so) await Kolejka.zapomnij('sesja-offline').catch(() => {});
  }
  pokazLogowanie();
  // Po pokazLogowanie(), bo ono czyści pole błędu.
  if (bladWejscia) document.getElementById('blad-logowania').textContent = bladWejscia;
}

/* ------------------------------------------- R9: dźwięk przy OTWARTEJ aplikacji

   Push (sw.js) dzwoni przy zamkniętej aplikacji; przy otwartej program w biurze
   odkłada te same zdarzenia na 10 minut (flotex.py → a_zdarzenia), a my pytamy
   o nie co 25 s (razem z wysyłką kolejki) i po powrocie na kartę — jak GK Trasy.
   Pierwsze pytanie po wejściu tylko ustawia numer — start aplikacji niczego nie gra;
   własnych ruchów program nie oddaje (procz). Kilka naraz → jeden dźwięk,
   najpoważniejszy. GK Flota: „STOI” → 'zatrzymanie', poważna usterka → 'awaria',
   przegląd do zatwierdzenia / odrzucony → 'pilne', terminy → 'info' (rodzaj
   wybiera program, pole „dzwiek”). */
const WAGA_DZWIEKU = { info: 1, pilne: 2, awaria: 3, zatrzymanie: 4 };
const stanZdarzen = { od: null, wDrodze: false };

function najwazniejszeZdarzenie(lista) {
  return (lista || []).reduce((a, b) =>
    (WAGA_DZWIEKU[b.dzwiek] || 1) > (WAGA_DZWIEKU[a && a.dzwiek] || 0) ? b : a, null);
}

async function sprawdzZdarzenia() {
  if (stanZdarzen.wDrodze || !stan.uz || !stan.token || stan.sesjaWygasla || !navigator.onLine
      || document.hidden) return;
  stanZdarzen.wDrodze = true;
  try {
    const pierwsze = stanZdarzen.od == null;
    const odp = await API.get('/api/zdarzenia' + (pierwsze ? '' : '?od=' + encodeURIComponent(stanZdarzen.od)));
    if (!odp || odp.od == null) return;
    stanZdarzen.od = odp.od;
    const nowe = pierwsze ? [] : (odp.zdarzenia || []);
    const glowne = najwazniejszeZdarzenie(nowe);
    if (!glowne) return;
    pokazNoweNaDzwonku(true);       // 10.12.2026: kropka „nowe” na dzwonku do otwarcia okna powiadomień
    Dzwiek.zagraj(WAGA_DZWIEKU[glowne.dzwiek] ? glowne.dzwiek : 'info');
    komunikat((glowne.tytul || 'Nowe powiadomienie') + (nowe.length > 1 ? ` (+${nowe.length - 1})` : ''),
      glowne.dzwiek === 'info' ? '' : (glowne.dzwiek === 'pilne' ? 'uwaga' : 'blad'));
    // Bieżący ekran ze świeżymi danymi — ale nie spod palca (otwarte okno, pisanie).
    const ekran = EKRANY[stan.ekran];
    if (ekran && ekran.poSynchronizacji && moznaPrzeladowacTeraz(biezacaChwila())) ekran.poSynchronizacji();
  } catch (e) {
    /* bez programu — następna próba za 25 s */
  } finally {
    stanZdarzen.wDrodze = false;
  }
}

async function wejdzDoAplikacji() {
  document.getElementById('ekran-logowania').classList.add('ukryty');
  document.getElementById('aplikacja').classList.remove('ukryty');
  document.getElementById('menu-imie').textContent = stan.uz.imie;
  document.getElementById('menu-rola').textContent = etykietaRoli(stan.uz);   // 2026-11-23: rola pod imieniem, program stały
  // D103: odpowiedz logowania nie niesie `moje_auto` ani `etykieta_roli` - biuro/administrator dopytuje /api/ja
  // (bez sieci zostaje, co bylo).
  if (jestBiuro() && (stan.uz.moje_auto === undefined || stan.uz.etykieta_roli === undefined) && stan.online !== false) {
    try {
      const ja = await API.get('/api/ja');
      stan.uz.moje_auto = !!ja.moje_auto;
      if (ja.etykieta_roli) stan.uz.etykieta_roli = ja.etykieta_roli;
      document.getElementById('menu-rola').textContent = etykietaRoli(stan.uz);
    } catch (e) { /* bez menu Moje auto */ }
  }
  menuDlaRoli();
  odswiezBanerDzwieku();
  // Personalizacja z konta (wygląd tej osoby na każdym urządzeniu); dodatek, nie wstrzymuje wejścia.
  Personalizacja.pobierz().catch(() => {});
  // Zanim cokolwiek narysujemy: czy przeglądarka na pewno ma komplet plików
  // z jednej wersji. Gdy nie — funkcja sama przeładuje aplikację.
  await sprawdzSpojnoscWersji();
  poprosOTrwalaPamiec();
  await wczytajSlowniki();
  menuDlaRoli();                  // 10.12.2026: „Zadzwoń do biura” potrzebuje ustawień (numer) — po słownikach jeszcze raz
  sprawdzNowePowiadomienia();     // kropka „nowe” na dzwonku (dodatek, nie wstrzymuje wejścia)
  synchronizuj();
  wyslijZapisyBiura();
  // Zdarzenia od tej chwili — pierwsze pytanie tylko ustawia numer (start nic nie gra).
  stanZdarzen.od = null;
  sprawdzZdarzenia();
  // Aplikacja otwarta dotknięciem powiadomienia startuje na jego ekranie.
  const zPowiadomienia = ekranZAdresu();
  pokazEkran(ekranDozwolony(zPowiadomienia) ? zPowiadomienia : (jestBiuro() ? 'pulpit' : 'moj'));
  Powiadomienia.odnow();
  // Tylko konto biura z hasłem krótszym niż 8 znaków (D46). Konta z GK Trasy to
  // kierowcy — ich hasło (także dawne 4 cyfry) może być dowolne (D74), więc żadnego ostrzeżenia.
  if (stan.uz.haslo_startowe && jestBiuro() && stan.uz.zrodlo !== 'trasex') oknoStartowegoHasla();
}

/* Trwała pamięć: bez niej iOS i Android mogą po cichu wyczyścić IndexedDB
   aplikacji, której dawno nie otwierano albo gdy brakuje miejsca — a tam
   leży kolejka niewysłanych przeglądów ze zdjęciami. Prosimy raz na
   uruchomienie, po zalogowaniu (Chrome chętniej się zgadza, gdy strona
   jest „używana”). Odmowa niczego nie psuje, więc żadnego komunikatu. */
let prosilismyOPamiec = false;
function poprosOTrwalaPamiec() {
  if (prosilismyOPamiec) return;
  prosilismyOPamiec = true;
  try {
    const pamiec = navigator.storage;
    if (!pamiec || typeof pamiec.persist !== 'function') return;
    const juz = typeof pamiec.persisted === 'function' ? pamiec.persisted() : Promise.resolve(false);
    juz.then(trwala => trwala || pamiec.persist()).catch(() => { /* trudno */ });
  } catch (e) { /* stara przeglądarka — działa jak dotąd */ }
}

document.addEventListener('DOMContentLoaded', uruchom);

/* =========================================================================
   JAK DODAĆ EKRAN — cztery kroki, nic więcej

   1. W swoim pliku ekranów dopisz wpis do rejestru. Pełny zestaw kluczy,
      innych nie ma:

        EKRANY.terminy = {
          tytul: 'Terminy',              // WYMAGANY — trafia do nagłówka
          tylkoBiuro: true,              // opcjonalny próg roli
          tylkoAdministrator: false,     // opcjonalny, wyższy próg roli
          poSynchronizacji() {           // opcjonalne odświeżanie po wysyłce
            if (stan.ekran === 'terminy') odswiezEkran();
          },
          async rysuj(pole, param) { … } // WYMAGANY, zawsze async
        };

      rysuj() ma zawsze trzy kroki i tylko trzy:
        (1) await na dane — sprobuj(() => API.get('/api/terminy')) || [];
        (2) JEDNO przypisanie do pole.innerHTML z jednego szablonu
            (warunki `${warunek ? '…' : ''}`, listy `.map(…).join('')`);
        (3) przypięcie zdarzeń: pole.querySelector('#t-nowy').onclick = …
            albo pole.querySelectorAll('[data-termin]').forEach(…).
      KAŻDY tekst z bazy idzie przez escHtml() — rejestracja, uwagi i imiona
      przychodzą od ludzi. Uchwyty przez .onclick =, nie addEventListener.
      Prefiksy id krótkie i lokalne dla ekranu: p- pojazdy, pr- przeglądy,
      t- terminy, u- ustawienia, us- usterki, k- konta.

   2. Dopisz pozycję w menu bocznym w index.html:
        <button data-ekran="terminy" class="tylko-biuro"><span class="ikona-menu" data-ikona="plan"></span> <span>Terminy</span></button>
      Klasa tylko-biuro / tylko-kierowca / tylko-administrator albo żadna.
      Menu nie potrzebuje kodu — uchwyty podpina uruchom().

   3. Jeśli ekran ma stać w pasku dolnym telefonu, dopisz go do PASEK_BIURA
      albo PASEK_KIEROWCY w tym pliku. Dokładnie cztery pozycje na rolę —
      piąta nie mieści się kciukowi.

   4. Jeśli to NOWY plik .js, dopisz go w DWÓCH listach: <script> w
      index.html i ZASOBY w sw.js. Pominięcie w sw.js daje program, który
      działa przy zasięgu, a bez zasięgu nie wstaje wcale.

   Do dyspozycji masz stąd: stan, escHtml, poLudzku, komunikat, zajety,
   odmiana, kilometry, dzisiaj, godzinaTeraz, czasTeraz, polskaData,
   samaGodzina, API, sprobuj, doKolejki, synchronizuj, okno, zamknijOkno,
   potwierdz, pokazEkran, odswiezEkran, jestBiuro, jestAdministratorem,
   Motyw, trybOffline, ujeciaObowiazkowe, punktyPrzegladu, przyciskPowrotu,
   podepnijPowrot.
   Własnego fetch, własnego escapowania i własnego modala NIE piszemy.
   ========================================================================= */
