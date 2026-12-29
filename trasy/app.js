/* Rdzen aplikacji: logowanie, przelaczanie ekranow, rozmowa z serwerem
   i wysylanie kolejki offline.                                              */

const WERSJA_SKRYPTU = 'trasex-1ab465533ee5';   // stempluje zbuduj.py

/* Pamięć przeglądarki (localStorage) — wyłącznie przez Pamiec i ZAWSZE
   z przedrostkiem „gk-trasy.”.

   Od D33 aplikacja stoi też na GitHub Pages (od D42: https://milo252-gk.github.io/
   gk-panel-aplikacje/trasy/ — jedna strona wszystkich aplikacji GK). Wszystkie aplikacje GK na Pages — GK Flota, Panel,
   Lider, UR, KJ — mają TO SAMO źródło https://milo252-gk.github.io, a
   localStorage jest wspólny dla całego źródła. Klucz 'token' bez przedrostka
   znaczyłby, że zalogowanie w GK Trasy wylogowuje z GK Flota i odwrotnie —
   albo gorzej: że GK Trasy wysyła swojemu serwerowi token GK Floty.

   Do tego sam DOSTĘP do localStorage w Safari w trybie prywatnym rzuca
   wyjątkiem — stąd try/catch w każdej funkcji.                              */
const Pamiec = (() => {
  const PRZEDROSTEK = 'gk-trasy.';
  // Klucze z czasów bez przedrostka. Przenosimy je raz, żeby aktualizacja
  // nikogo nie wylogowała i nie zgubiła motywu ani udostępniania położenia.
  const STARE = ['token', 'motyw', 'push', 'sledzenie'];
  function wspolneZrodlo(host) { return /(^|\.)github\.io$/i.test(String(host || '')); }
  function czytaj(k) {
    try { const w = localStorage.getItem(PRZEDROSTEK + k); return w === null ? '' : w; }
    catch (e) { return ''; }
  }
  function zapisz(k, v) {
    try { localStorage.setItem(PRZEDROSTEK + k, String(v)); return true; }
    catch (e) { return false; }
  }
  function usun(k) {
    try { localStorage.removeItem(PRZEDROSTEK + k); } catch (e) { /* nie ma czego kasować */ }
  }
  /* Przenosimy TYLKO pod adresem, który należał wyłącznie do GK Trasy
     (program w biurze, firmowe wifi, tunel). Na wspólnym źródle Pages klucz
     'token' bez przedrostka jest CUDZY — zostawiła go GK Flota sprzed zmiany —
     i przejęcie go wylogowałoby kierowcę z GK Flota. */
  function przenies(host) {
    if (wspolneZrodlo(host)) return 0;
    let ile = 0;
    STARE.forEach(k => {
      try {
        const stara = localStorage.getItem(k);
        if (stara === null) return;
        if (localStorage.getItem(PRZEDROSTEK + k) === null) localStorage.setItem(PRZEDROSTEK + k, stara);
        localStorage.removeItem(k);
        ile++;
      } catch (e) { /* tryb prywatny — nie ma czego przenosić */ }
    });
    return ile;
  }
  /* Klucze WSPÓLNE wszystkich programów GK (bez przedrostka gk-trasy.) —
     dziś tylko motyw: jeden wybór dla GK Trasy, GK Flota i Panelu. Lista
     zamknięta, żeby nikt tędy nie sięgnął po cudzy klucz (np. 'token'). */
  const WSPOLNE = ['gk.motyw'];
  function czytajWspolny(k) {
    if (WSPOLNE.indexOf(k) < 0) return null;
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function zapiszWspolny(k, v) {
    if (WSPOLNE.indexOf(k) < 0) return false;
    try { localStorage.setItem(k, String(v)); return true; } catch (e) { return false; }
  }
  function usunWspolny(k) {
    if (WSPOLNE.indexOf(k) < 0) return;
    try { localStorage.removeItem(k); } catch (e) { /* nie ma czego kasować */ }
  }
  return { PRZEDROSTEK, czytaj, zapisz, usun, przenies, wspolneZrodlo,
           czytajWspolny, zapiszWspolny, usunWspolny };
})();
Pamiec.przenies(location.hostname);

const stan = {
  token: Pamiec.czytaj('token'),
  uz: null,
  ekran: '',
  ustawienia: {},
  klienci: [],
  pojazdy: [],
  online: navigator.onLine,
  bezSerwera: false,       // sieć jest, a program w biurze nie odpowiada (pasek połączenia)
  wKolejce: 0,
  zdjecWKolejce: 0,        // ile zdjęć leży w zapisach czekających w tym urządzeniu (pasek połączenia)
  synchronizuje: false,
  trybOffline: null,       // D78: {login, id, do} — zalogowano hasłem bez sieci (bez tokenu)
  // D43: konta z Panelu w programie (z /api/zyje; zapamiętane na start bez sieci). Od 2026-11-26 pole logowania i tak „Hasło”.
  trybD43: Pamiec.czytaj('d43') === '1',
};

const EKRANY = {};          // wypelniaja go biuro.js i kierowca.js
const MAKS_PROB = 5;        // po tylu nieudanych probach zapis ladzie wsrod odrzuconych
/* Blad SERWERA (5xx, `serwer: true` w odpowiedzi) nie jest wina zapisu: nie liczy sie do MAKS_PROB, tylko
   wydluza odstep (30 s, 1 min, 2 min ... najwyzej 30 min). Dowod i tak lezy na serwerze (odrzucone/) i w telefonie. */
const ODSTEP_BLEDU_SERWERA_S = 30;
const MAKS_ODSTEP_BLEDU_SERWERA_S = 30 * 60;
function odstepBleduSerwera(ile) {
  return Math.min(MAKS_ODSTEP_BLEDU_SERWERA_S, ODSTEP_BLEDU_SERWERA_S * Math.pow(2, Math.max(0, ile - 1))) * 1000;
}

/* ------------------------------------------------------------- drobiazgi */

/* Ikona liniowa (gk-ikony.js, STYL-GK §8) przed napisem przycisku — zamiast emoji. */
function ikonka(nazwa, rozmiar, poTekscie) {
  // poTekscie: ikona stoi PO napisie (np. „Następny →”) — odstęp z lewej, nie z prawej.
  return '<span class="ik ik-' + nazwa + (poTekscie ? ' ik-po' : '') + '">' + GKIkony.html(nazwa, rozmiar || 16) + '</span>';
}

function escHtml(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Komunikaty przeglądarki są po angielsku, a widzi je kierowca na dworze,
   przy kliencie. „Failed to fetch" nie mówi mu nic; „Brak zasięgu — zapisałem
   w telefonie" mówi wszystko. Tłumaczymy w JEDNYM miejscu, bo wyciekały
   z pięciu różnych. */
function poLudzku(e) {
  if (!e) return 'Coś poszło nie tak. Spróbuj jeszcze raz.';
  const nazwa = String(e.name || '');
  const tekst = String(e.message || '');
  if (nazwa === 'QuotaExceededError' || /quota|full disk|exceeded its quota/i.test(tekst)) {
    return 'Brak miejsca w pamięci telefonu. Usuń stare zdjęcia albo nieużywane aplikacje '
      + '— zapisy czekające na wysłanie zostają nietknięte.';
  }
  if (e.przekroczonoCzas) {
    // Limit czasu zapytania (etap 3): program w biurze nie odpowiedział — to NIE jest błąd zapisu kierowcy,
    // jego zapisy leżą w kolejce telefonu i wyślą się same.
    return 'Program w biurze nie odpowiedział na czas. Sprawdź zasięg i spróbuj za chwilę '
      + '— zapisy w kolejce wyślą się same.';
  }
  // Pamięć urządzenia (IndexedDB) przerwała zapis — przed gałęzią „AbortError”, bo przerwana transakcja też się tak nazywa.
  if (/indexeddb|object stores|database|transaction/i.test(tekst)) {
    return 'Pamięć telefonu nie odpowiada. Zamknij i otwórz aplikację jeszcze raz.';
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
  if (/insecure/i.test(tekst)) {
    return 'Przeglądarka w trybie prywatnym nie pozwala nic zapisać. Otwórz aplikację '
      + 'w zwykłym oknie.';
  }
  // Komunikaty z naszego serwera są już po polsku — te przepuszczamy bez zmian.
  return tekst || 'Coś poszło nie tak. Spróbuj jeszcze raz.';
}

/* Wybór motywu: jasny, ciemny albo „jak w telefonie”.

   Trzyma się TEGO URZĄDZENIA, a nie konta, i to jest celowe. Ekran logowania
   rysuje się, zanim serwer zdąży powiedzieć, kto się loguje; telefon w busie
   bywa wspólny; a kierowca w słońcu i biuro po zmroku chcą czego innego na tym
   samym koncie. Z tego samego powodu wyloguj() NIE kasuje tego klucza.

   Reguła „który motyw” istnieje w programie DWA razy: tutaj i w skrypcie
   w <head> index.html, bo tamten musi wykonać się jeszcze przed arkuszem.
   Wolno je zmieniać wyłącznie razem — smoke.js wykonuje tamten kod na
   atrapach i porównuje wynik z Motyw.policz.

   Klucz jest WSPÓLNY dla programów GK: „gk.motyw” (Panel Zarządczy GK
   i GK Flota czytają ten sam). Na github.io wszystkie stoją pod jednym
   źródłem, a osoba z trzema programami ustawiała motyw trzy razy.
   Własny „gk-trasy.motyw” to już tylko migracja: przejmij() przenosi go raz
   do wspólnego i KASUJE. Gdyby zostawał, wybór „jak w telefonie” w innym
   programie (on kasuje gk.motyw) wskrzeszałby tutaj stary wybór.          */
const MOTYW_WSPOLNY = 'gk.motyw';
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
    let w = Pamiec.czytajWspolny(MOTYW_WSPOLNY);
    // Obca wartość (np. 'auto') = brak klucza. Własny klucz istnieje już tylko
    // przed przejęciem (albo gdy przejęcie się nie udało — tryb prywatny).
    if (w !== 'jasny' && w !== 'ciemny') w = Pamiec.czytaj('motyw');
    return (w === 'jasny' || w === 'ciemny') ? w : 'auto';
  },
  /* Raz, przy starcie: własny klucz → wspólny. Wspólny już ustawiony (inny
     program GK) wygrywa — własny wtedy tylko znika. Gdy zapis się nie uda
     (tryb prywatny), własny zostaje, żeby nie zgubić wyboru. */
  przejmij() {
    const wlasny = Pamiec.czytaj('motyw');
    if (!wlasny) return;
    const wspolny = Pamiec.czytajWspolny(MOTYW_WSPOLNY);
    const wspolnyUstawiony = wspolny === 'jasny' || wspolny === 'ciemny';
    if (!wspolnyUstawiony && (wlasny === 'jasny' || wlasny === 'ciemny')
        && !Pamiec.zapiszWspolny(MOTYW_WSPOLNY, wlasny)) return;   // tryb prywatny — zostaje stary
    Pamiec.usun('motyw');
  },
  zastosuj() {
    const wybor = this.odczytaj();
    let motyw = this.policz(wybor === 'auto' ? '' : wybor, this.systemCiemny());
    // Personalizacja Panelu SP (10.12.2026): tryb Jasny/Ciemny z okna konta (bez wyboru — według systemu) bez względu
    // na „gk.motyw”. Bez personalizacji (telefon, kierowca) — jak dotąd.
    const wym = Personalizacja.wymuszony();
    if (wym) motyw = wym.baza;
    const korzen = document.documentElement;
    korzen.setAttribute('data-motyw', motyw);
    korzen.style.colorScheme = motyw === 'ciemny' ? 'dark' : 'light';
    const pasek = document.querySelector('meta[name=theme-color]');
    if (pasek) pasek.setAttribute('content', wym && wym.pasek ? wym.pasek : (motyw === 'ciemny' ? '#191817' : '#4E4E4E'));
    return motyw;
  },
};
Motyw.przejmij();

/* ------------------------------------------- Personalizacja (wygląd konta)

   Ustawienia → Moje konto → „Wygląd” (od 12.12.2026; wcześniej okno „Personalizacja” z przycisku w nagłówku): Jak w systemie /
   Jasny / Ciemny / Wysoki kontrast, wielkość tekstu — każda rola, telefon i komputer. Logika (kopia w urządzeniu pod „gk-trasy.personalizacja”, zapis na koncie GET/POST /api/personalizacja,
   wspólny telefon, kolejka zapisów) jest we wspólnym gk-personalizacja.js — kopia 1:1 z huba (wspolne/klient), ta sama w GK Trasy
   i GK Flota; tu tylko podłączenie pamięci, API i osoby. Listy i barwy: gk-motywy.js. */
const Personalizacja = window.GKPersonalizacja.utworz({
  pamiec: { czytaj: k => Pamiec.czytaj(k), zapisz: (k, v) => Pamiec.zapisz(k, v), usun: k => Pamiec.usun(k) },
  api: { get: a => API.get(a), post: (a, d) => API.post(a, d) },
  osoba: () => (stan.uz ? stan.uz.id : null),
  motyw: Motyw,
  komunikat: (t, r) => komunikat(t, r),
  slowoUrzadzenia: f => slowoUrzadzenia(f),
});
const MOTYWY_GK = Personalizacja.MOTYWY_GK;

/* Dymek — jeden wzór wszystkich aplikacji GK (2026-10-16, jak hala.css → .komunikat):
   '' informacja (grafit) · 'ok' zielony · 'uwaga' żółty · 'blad' czerwony. 4 s, błąd 7 s:
   błąd czyta się w busie albo na rampie, nie przy biurku (do 2026-10-16 2,8 s i 5,2 s —
   inaczej niż w pozostałych aplikacjach GK). Te same czasy w GK Flota. */
const CZAS_KOMUNIKATU_MS = 4000;
const CZAS_BLEDU_MS = 7000;
function komunikat(tresc, rodzaj, trwaly) {
  const pole = document.getElementById('komunikaty');
  if (!pole) return;
  const e = document.createElement('div');
  e.className = 'komunikat ' + (rodzaj || '');
  e.textContent = tresc;                  // textContent — w dymek nie da się wstrzyknąć HTML
  pole.appendChild(e);
  const schowaj = () => { e.style.opacity = '0'; setTimeout(() => e.remove(), 250); };
  e.onclick = schowaj;                    // STYL-GK §1: dotknięcie dymku zamyka go
  // `trwaly` — dymek zostaje, dopóki człowiek go nie dotknie (etap 3: „NIE ZAPISANO” nie może zniknąć sam
  // po kilku sekundach, bo kierowca patrzy wtedy na klienta, a nie na telefon).
  if (!trwaly) setTimeout(schowaj, rodzaj === 'blad' ? CZAS_BLEDU_MS : CZAS_KOMUNIKATU_MS);
}

/* Pasek „Zatwierdzono. Cofnij” (decyzja właściciela 11.12, jak „Odebrane. Cofnij” w Panelu GK): jeden naraz — nowa decyzja
   zastępuje pasek poprzedniej — przez CZAS_COFNIECIA_MS. Serwer przyjmuje cofnięcie trochę dłużej (zapas na wolne łącze). */
const CZAS_COFNIECIA_MS = 5000;
let pasekCofnij = null;
function zdejmijCofnij() {
  if (!pasekCofnij) return;
  clearTimeout(pasekCofnij.zegar);
  pasekCofnij.el.remove();
  pasekCofnij = null;
}
function zaproponujCofniecie(tresc, cofnij) {
  zdejmijCofnij();
  const pole = document.getElementById('komunikaty');
  if (!pole) return false;
  const el = document.createElement('div');
  el.className = 'komunikat cofnij-pasek';
  el.innerHTML = '<span class="tekst"></span><button type="button">Cofnij</button>';
  el.querySelector('.tekst').textContent = tresc;
  pole.appendChild(el);
  const moj = pasekCofnij = { el, zegar: setTimeout(zdejmijCofnij, CZAS_COFNIECIA_MS) };
  el.querySelector('button').addEventListener('click', () => {
    if (pasekCofnij !== moj) return;
    zdejmijCofnij();
    cofnij();
  });
  return true;
}

/* ---------------------------------------------- dźwięki (GKDzwieki, 2026-10-16)
   Jeden zestaw dźwięków wszystkich aplikacji GK — web/gk-dzwieki.js to kopia 1:1
   pliku huba (Produkcja/GK Panel Kierownika/wspolne/klient/gk-dzwieki.js), pilnuje
   .github/spojnosc.py; nie poprawiać tutaj. Miękkie dzwonki zamiast „8-bitowych”
   piknięć (właściciel 2026-10-16). Przełącznik w Moim koncie → Powiadomienia
   dotyczy TEGO urządzenia (Pamiec 'dzwiek': '0' = wyłączony, brak klucza = włączony,
   jak domyślnie w hali). Brak pliku (stara kopia w pamięci) = cisza, nie błąd. */
const Dzwiek = {
  wlaczony() { return Pamiec.czytaj('dzwiek') !== '0'; },
  ustaw(wlacz) { if (wlacz) Pamiec.usun('dzwiek'); else Pamiec.zapisz('dzwiek', '0'); },
  zagraj(rodzaj) {
    try { return !!(window.GKDzwieki && window.GKDzwieki.zagraj(rodzaj)); } catch (e) { return false; }
  },
};
if (window.GKDzwieki) window.GKDzwieki.wlaczony(() => Dzwiek.wlaczony());

/* Nowa wersja programu przyszla, ale ktos akurat cos wpisuje. Przeladowanie
   w tej chwili skasowaloby otwarte okno razem z podpisem odbiorcy i zdjeciami
   zrobionymi aparatem w aplikacji — tych nie ma w galerii telefonu. Dlatego
   przy otwartym oknie (albo polu z kursorem) tylko zapamietujemy, ze trzeba,
   i odswiezamy dopiero po zamknieciu okna.                                  */
let przeladowanieCzeka = false;

function moznaPrzeladowac() {
  if (document.body.classList.contains('okno-otwarte')) return false;
  const aktywny = document.activeElement;
  return !(aktywny && /^(INPUT|TEXTAREA|SELECT)$/.test(aktywny.tagName || ''));
}

function przeladujPoNowejWersji() {
  if (!moznaPrzeladowac()) {
    if (!przeladowanieCzeka) {
      komunikat('Jest nowa wersja — odświeży się, gdy skończysz (zamkniesz okno albo wyślesz formularz)');
    }
    przeladowanieCzeka = true;
    return;
  }
  przeladowanieCzeka = false;
  komunikat('Nowa wersja — odświeżam', 'ok');
  setTimeout(() => location.reload(), 400);
}

function sprobujZaleglegoPrzeladowania() {
  if (przeladowanieCzeka && moznaPrzeladowac()) przeladujPoNowejWersji();
}

/* Telefon moze wyrzucic zapisy czekajace na zasieg (podpisy, zdjecia), gdy
   brakuje mu miejsca — chyba ze strona dostanie pamiec „trwala". Prosimy
   o nia raz, po zalogowaniu. Odmowa niczego nie psuje. */
function poprosOTrwalaPamiec() {
  try {
    const pamiec = navigator.storage;
    if (!pamiec || !pamiec.persist) return;
    Promise.resolve(pamiec.persisted ? pamiec.persisted() : false)
      .then(juz => juz || pamiec.persist())
      .catch(() => { /* przegladarka nie chce — trudno */ });
  } catch (e) { /* starsza przegladarka */ }
}

let licznikZajetosci = 0;
function zajety(wlacz) {
  licznikZajetosci = Math.max(0, licznikZajetosci + (wlacz ? 1 : -1));
  document.getElementById('zajetosc').classList.toggle('ukryty', licznikZajetosci === 0);
}

/* „1 zapis", „2 zapisy", „5 zapisów" — inaczej komunikaty wygladaja niechlujnie. */
function odmiana(ile, jeden, dwa, piec) {
  const n = Math.abs(ile);
  if (n === 1) return jeden;
  const ostatnia = n % 10, dwieOstatnie = n % 100;
  if (ostatnia >= 2 && ostatnia <= 4 && (dwieOstatnie < 12 || dwieOstatnie > 14)) return dwa;
  return piec;
}

/* Data RRRR-MM-DD wedlug zegara TEGO telefonu, nie UTC. toISOString() liczy
   w UTC, wiec w Polsce miedzy polnoca a 01:00/02:00 dawal wczorajsza date:
   kierowca widzial wczorajsze zlecenie, a „Ten miesiac" zaczynal sie
   ostatniego dnia poprzedniego. Wszystkie daty z kalendarza ida przez to. */
function dataLokalna(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}
function dzisiaj() { return dataLokalna(new Date()); }
/* Znacznik czasu zapisany przez toISOString() (UTC) — na ekran po czasie lokalnym. */
/* Data i godzina na ekranie: „06.10.2026 14:20” (wzór GK, STYL-GK punkt 6). */
function czasZIso(iso) {
  const d = new Date(iso || '');
  return isNaN(d.getTime()) ? '' : chwilaNaEkranie(iso);   // §1d.6
}
/* Ekran dotykowy (palec) czy myszka — wykrycie jak w CSS: (pointer: coarse) = palec. Napisy „Dotknij…” / „Kliknij…”
   (decyzja P15 z 27.11, kalendarz od 5.12). */
function naDotyk() { return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches; }
function godzinaTeraz() { return new Date().toTimeString().slice(0, 5); }
function czasTeraz() {
  const d = new Date();
  return dataLokalna(d) + ' ' + d.toTimeString().slice(0, 8);
}
function polskaData(iso) {
  if (!iso) return '';
  const [r, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${r}`;
}
function samaGodzina(czas) { return czas ? String(czas).slice(11, 16) : ''; }
/* STYL-GK §1d.6 (właściciel 16.12, zmiana tego samego dnia): data na EKRANIE zawsze pełna — „16.12.2026”, chwila
   „16.12.2026 14:30” (bez „Dziś/Wczoraj”, bez przecinka). Jedno miejsce dla całej aplikacji; polskaData() daje to samo
   i zostaje tam, gdzie data idzie dalej (pole formularza, wydruk, szukanie). Eksporty (PDF, xlsx, nazwy plików) robi serwer. */
/* Dzień RRRR-MM-DD z zegara TEGO urządzenia (bez UTC); własna kopia, żeby funkcje daty nie zależały od reszty pliku. */
function dzienUrzadzenia(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dzienNaEkranie(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
}
function chwilaNaEkranie(t) {
  const s = String(t || '');
  if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {          // ISO z telefonu (UTC) → czas lokalny
    const d = new Date(s);
    return isNaN(d.getTime()) ? s : dzienNaEkranie(dzienUrzadzenia(d)) + ' ' + d.toTimeString().slice(0, 5);
  }
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(s);   // zapis bazy „2026-12-16 14:30:00” (czas biura)
  if (!m) return s;
  return m[2] ? `${dzienNaEkranie(m[1])} ${m[2]}` : dzienNaEkranie(m[1]);
}
/* „06.12.2026 07:50” z zapisu bazy „2026-12-06 07:50:00” — na ekranie polska kolejność i bez sekund. */
function dataZGodzina(czas) {
  if (!czas) return '';
  const godzina = samaGodzina(czas);
  return godzina ? chwilaNaEkranie(czas) : dzienNaEkranie(String(czas));   // §1d.6
}
/* Liczba na ekranie z przecinkiem dziesiętnym („316,5 km”, nie „316.5 km”). */
function liczbaPl(x) { return String(x).replace('.', ','); }
/* Status trasy na ekranie. W bazie klucze są bez polskich liter (zakonczona), więc samo
   zamienianie „_” na spację pokazywało biuru i kierowcy „zakonczona”. */
function etykietaStatusuTrasy(s) {
  return ({ planowana: 'planowana', w_toku: 'w toku', zakonczona: 'zakończona', odwolana: 'odwołana' })[s]
    || String(s || '').replace('_', ' ');
}
/* Numer trasy (właściciel 14.12.2026): stały numer z programu (trasy.id) — ten sam na karcie, u kierowcy, w Szukaj, w plikach
   eksportu i w nazwach folderów ze zdjęciami. Jedno miejsce zamiast powtórzeń. Trasa, której program jeszcze nie zapisał
   (brak numeru), dostaje „Nr — (czeka na zapis)”, nigdy „Nr undefined”. */
function numerTrasy(t) {
  const n = Number(t && t.id);
  return Number.isInteger(n) && n > 0 ? n : 0;
}
function napisNrTrasy(t) {
  const n = numerTrasy(t);
  return n ? 'Nr ' + n : 'Nr — (czeka na zapis)';
}
/* Plakietka „Nr 413” w kolorze GK — ten sam kształt co plakietka stanu (.plakietka), nie łamie się w środku. */
function plakietkaNrTrasy(t) {
  return `<span class="plakietka p-nr${numerTrasy(t) ? '' : ' p-nr-czeka'}" title="Numer trasy w programie">${escHtml(napisNrTrasy(t))}</span>`;
}
/* Jedna linia pod nazwą: data, kierowca i auto; pogrubione tylko kierowca i auto (STYL-GK §1d.9, 16.12). Pola mają różne nazwy w odpowiedziach (lista tras: kierowca_imie,
   pojazd_nazwa; „Na żywo”: kierowca, pojazd; Szukaj: auto_nazwa) — wołający podaje je w `o`, gdy są inne. */
function opisTrasyHtml(t, o) {
  const x = Object.assign({ data: t.data, kierowca: t.kierowca_imie, auto: t.pojazd_nazwa || t.auto_nazwa }, o || {});
  return [x.data ? escHtml(dzienNaEkranie(x.data)) : '', `<b>${escHtml(x.kierowca || 'bez kierowcy')}</b>`, `<b>${escHtml(x.auto || 'bez auta')}</b>`]
    .filter(Boolean).join(' · ');
}
/* Ten sam opis zwykłym tekstem (listy wyboru, tytuł ekranu): „Nr 413 · Kalisz – Ostrów · 14.12.2026 · Jan Kowalski · DAF”. */
function etykietaTrasy(t, o) {
  const x = Object.assign({ data: t.data, kierowca: t.kierowca_imie, auto: t.pojazd_nazwa || t.auto_nazwa }, o || {});
  return [napisNrTrasy(t), t.nazwa || '', x.data ? dzienNaEkranie(x.data) : '', x.kierowca || 'bez kierowcy', x.auto || 'bez auta']
    .filter(Boolean).join(' · ');
}
/* Chwila z programu („2026-10-06 14:20:33”, czas biura) albo z telefonu (ISO z „Z”)
   → „06.10.2026 14:20” (STYL-GK §6). B4 2026-10-16: biuro widziało surowe
   „2026-10-06 14:20” na osi punktu, w Kontach, Kopiach i Pages — GK Flota od dawna
   pisze po ludzku (czasLokalny). Bez rozpoznanego wzoru — tekst bez zmian. */
function czasNaEkran(t) {
  const s = String(t || '');
  if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) return czasZIso(s) || s;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s);
  return m ? chwilaNaEkranie(s) : s;   // §1d.6
}

/* ---------------------------------------------------------------- okienko */

/* Okno ze zdjęciem albo podpisem nie znika od dotknięcia obok bez pytania.
   Zdjęcia robione aparatem w aplikacji nie trafiają do galerii telefonu, więc
   ich utrata oznacza powrót pod rampę, a podpisu klienta nikt nie powtórzy.
   Sam tekst (wyszukiwarka, notatka, wybrany chip) pytania nie wywołuje — pytanie
   przy każdym oknie uczyło odpowiadać „tak” bez czytania (właściciel, 2026-10-12). */
function oknoMaTresc() {
  const pole = document.getElementById('okno-tresc');
  if (!pole || document.getElementById('okno-tlo').classList.contains('ukryty')) return false;
  return !!pole.querySelector('.miniatura, .pole-podpisu.zapelnione');
}

/* Druga linijka pytania. „Telefon” tylko na telefonie (STYL-GK §6) — ten sam
   próg co menu i „Jak w systemie” (komputer od 821 px).                     */
function opisPorzuceniaOkna() {
  const naKomputerze = typeof window.matchMedia === 'function'
    && window.matchMedia('(min-width:821px)').matches;
  return naKomputerze ? 'Zdjęcia i podpis z tego okna przepadną.'
    : 'Zdjęcia i podpis z tego okna przepadną — nie ma ich w galerii telefonu.';
}

async function zamknijZPytaniem() {
  if (oknoMaTresc() && !await potwierdz('Porzucić to, co wpisane?', opisPorzuceniaOkna())) return;
  zamknijOkno();
}

/* konto: true — okno „Moje konto” w wyglądzie okna konta aplikacji hali (style.css → .okno-konta). */
/* klasa — dodatkowa klasa tła tego jednego okna (np. 'okno-powiadomien'); następne okno ją zdejmuje. */
let _klasaOkna = '';
function okno({ tytul, tresc, przyciski, poOtwarciu, szerokie, konto, szkic, ikona, klasa }) {
  const tlo = document.getElementById('okno-tlo');
  tlo.classList.toggle('okno-konta', !!konto);
  if (_klasaOkna) tlo.classList.remove(_klasaOkna);
  _klasaOkna = klasa || '';
  if (_klasaOkna) tlo.classList.add(_klasaOkna);
  const poleTytulu = document.getElementById('okno-tytul');
  poleTytulu.textContent = tytul || '';
  if (ikona) poleTytulu.insertAdjacentHTML('afterbegin', ikonka(ikona));   // ikona liniowa przed tytułem (STYL-GK §8)
  const poleTresci = document.getElementById('okno-tresc');
  poleTresci.innerHTML = tresc || '';
  const stopka = document.getElementById('okno-stopka');
  stopka.innerHTML = '';
  (przyciski || []).forEach(p => {
    const b = document.createElement('button');
    b.textContent = p.napis;
    if (p.ikona) b.insertAdjacentHTML('afterbegin', ikonka(p.ikona));
    b.className = p.klasa || '';
    b.onclick = () => p.klik(zamknijOkno);
    stopka.appendChild(b);
  });
  document.getElementById('okno').style.maxWidth = szerokie ? '880px' : '';   // STYL-GK §1d.12: szerokie okno 880 px (zwykłe 560 px w style.css)
  tlo.classList.remove('ukryty');
  odswiezZnacznikOkna();
  poleTresci.scrollTop = 0;
  szkicOkna = szkic || '';
  // Nowe okno: słuchacz szkicu POPRZEDNIEGO formularza schodzi z wspólnego #okno-tresc (inaczej pisanie tutaj
  // zapisywałoby się także pod nazwą tamtego szkicu — 2026-11-26, jak we Flocie).
  const nrOkna = Szkice.odepnij(poleTresci);
  const poPoOtwarciu = poOtwarciu ? Promise.resolve(poOtwarciu(poleTresci)).catch(() => {}) : Promise.resolve();
  // Szkic (2026-11-18): niezapisany formularz wraca po odświeżeniu strony albo powrocie programu; zamknięcie okna
  // (zapis, „Anuluj”, krzyżyk) go kasuje, a odświeżenie strony — nie. Przypinamy tylko, gdy w międzyczasie nie
  // otworzyło się inne okno (poOtwarciu bywa asynchroniczne).
  if (szkic) poPoOtwarciu.then(() => { if (poleTresci._szkicNr === nrOkna) Szkice.przypnij(poleTresci, szkic); });
  return zamknijOkno;
}
let szkicOkna = '';
function zamknijOkno() {
  if (szkicOkna) { Szkice.usun(szkicOkna); szkicOkna = ''; }
  document.getElementById('okno-tlo').classList.add('ukryty');
  odswiezZnacznikOkna();
}

/* ----------------------------------------------------- szkice formularzy

   Niezapisany formularz (okno albo ekran) leży w pamięci przeglądarki tego komputera pod kluczem
   „gk-trasy.szkic.<id osoby>.<nazwa>” (ta sama konwencja przedrostka co reszta pamięci Tras; istniejących kluczy
   i kolejki nie ruszamy). Po odświeżeniu strony, po aktualizacji programu albo po powrocie połączenia pytamy
   „Przywrócić niezapisane?”. Szkic kasuje zapis, zamknięcie okna i „Odrzuć”; ważny jest dobę. Pola haseł, PIN-ów,
   tokenów i kluczy z formularzy nigdy do szkicu nie trafiają. Wyjątek: szkic kreatora importu (import.js) trzyma numer
   wgranego pliku Excela — to uchwyt pliku w programie (ważny godzinę), nie token sesji ani hasło. */
const Szkice = (() => {
  const WAZNOSC_MS = 24 * 60 * 60 * 1000;
  const TAJNE = /(^|[-_])(pin|haslo|hasło|token|sekret|klucz)([-_]|$)|password/i;
  const klucz = nazwa => 'szkic.' + (stan.uz ? stan.uz.id : 0) + '.' + nazwa;
  function usun(nazwa) { Pamiec.usun(klucz(nazwa)); }
  function czytaj(nazwa) {
    let s = null;
    try { s = JSON.parse(Pamiec.czytaj(klucz(nazwa)) || 'null'); } catch (e) { s = null; }
    if (!s || !s.pola || !(Date.now() - s.czas < WAZNOSC_MS)) { if (s) usun(nazwa); return null; }
    return s;
  }
  function zapisz(nazwa, pola) { Pamiec.zapisz(klucz(nazwa), JSON.stringify({ pola, czas: Date.now() })); }
  /* Wartości pól kontenera: po id (pola tekstowe, listy, pola wyboru) i po nazwie (przyciski radiowe). */
  function zbierz(kontener, filtr) {
    const pola = {};
    kontener.querySelectorAll('input, textarea, select').forEach(el => {
      const typ = (el.type || '').toLowerCase();
      if (['password', 'file', 'button', 'submit', 'hidden'].includes(typ)) return;
      if (TAJNE.test(el.id || '') || TAJNE.test(el.name || '') || /password/.test(el.autocomplete || '')) return;
      if (typ === 'radio') { if (el.name && el.checked) pola['r:' + el.name] = el.value; return; }
      if (!el.id || (filtr && !filtr.test(el.id))) return;
      pola[el.id] = typ === 'checkbox' ? !!el.checked : el.value;
    });
    return pola;
  }
  function wypelnij(kontener, pola) {
    Object.keys(pola).forEach(k => {
      const v = pola[k];
      if (k.startsWith('r:')) {
        const r = [...kontener.querySelectorAll('input[type=radio]')].find(x => x.name === k.slice(2) && x.value === v);
        if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
        return;
      }
      const el = kontener.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(k) : k));
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) return;
      else el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  /* Pilnuje formularza: najpierw (gdy jest szkic różny od stanu wyjściowego) pyta o przywrócenie, potem zapisuje każdą
     zmianę. Zmiana wracająca do stanu wyjściowego kasuje szkic. `opcje.filtr` — wzorzec id pól objętych szkicem. */
  /* Okno ma JEDNO pole treści (#okno-tresc), a ekrany jedno #tresc — na wszystkie formularze. Słuchacz poprzedniego
     formularza musi zejść, inaczej pisanie w następnym zapisywałoby się też pod nazwą poprzedniego szkicu (2026-11-26,
     ta sama poprawka co we Flocie). Licznik _szkicNr unieważnia przypięcie, które czeka jeszcze na odpowiedź
     „Przywrócić?” starego formularza. Zwraca bieżący numer. */
  function odepnij(kontener) {
    if (!kontener) return 0;
    kontener._szkicNr = (kontener._szkicNr || 0) + 1;
    if (kontener._odepnijSzkic) kontener._odepnijSzkic();
    return kontener._szkicNr;
  }
  async function przypnij(kontener, nazwa, opcje) {
    const o = opcje || {};
    if (!kontener) return;
    const nr = odepnij(kontener);
    if (!stan.uz || !kolejkowanieBiuraWlaczone()) return;
    const wyjsciowe = zbierz(kontener, o.filtr);
    const s = czytaj(nazwa);
    // Szkic zapisany starszą wersją mógł objąć więcej pól niż dzisiejszy filtr (np. dzień, kierowca, auto trasy) —
    // te pola zapisują się od razu, więc przywrócenie ich nadpisałoby cudze zmiany (recenzja 17.12). Bierzemy tylko pola z filtra.
    if (s && o.filtr) s.pola = Object.fromEntries(Object.entries(s.pola).filter(([k]) => k.startsWith('r:') || o.filtr.test(k)));
    if (s && JSON.stringify(s.pola) !== JSON.stringify(wyjsciowe)) {
      const o2 = new Date(s.czas);
      const kiedy = String(o2.getHours()).padStart(2, '0') + ':' + String(o2.getMinutes()).padStart(2, '0');
      const przywroc = await potwierdz('Przywrócić niezapisane?', `Z ${kiedy} jest tu niezapisany formularz — przywrócić to, co wpisano?`,
        { tak: 'Przywróć', nie: 'Odrzuć' });
      if (kontener._szkicNr !== nr) return;          // w czasie pytania otworzył się inny formularz — szkic czeka dalej
      if (przywroc) wypelnij(kontener, s.pola);
      else usun(nazwa);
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

/* Co robimy, gdy otwiera się albo zamyka okno modalne.

   To jest CZWARTE podejście do jednego błędu: mapa Leaflet malowała się nad
   oknem. Trzy poprzednie poprawki siedziały w arkuszu (z-index, isolation,
   klasa na body) i u nas działały, a u właściciela nie. Ta nie polega na
   arkuszu wcale: style wpisujemy elementom WPROST, z !important, prosto stąd.
   Styl inline z !important stoi w kaskadzie wyżej niż jakikolwiek arkusz —
   nasz, stary z pamięci podręcznej, czy wstrzyknięty przez rozszerzenie.

   Przy otwartym oknie: każdy kontener mapy (po klasie Leafletu, nie tylko
   naszej) dostaje visibility:hidden, a warstwy okien — najwyższy możliwy
   z-index. Przy zamknięciu wszystko wraca i mapy dostają invalidateSize,
   bo Leaflet nie przelicza rozmiaru, gdy był niewidoczny.                   */
const NAJWYZSZY_ZINDEX = '2147483647';

/* Mapy wyjete z dokumentu na czas okna: [element, znacznik miejsca]. Znacznik
   to pusty komentarz wstawiony tam, gdzie stala mapa — po zamknieciu okna
   mapa wraca dokladnie w to miejsce. Jesli ekran zdazyl sie w miedzyczasie
   przerysowac i znacznika juz nie ma, mapy nie wstawiamy nigdzie: nowy ekran
   zrobil sobie nowa. */
let schowaneMapy = [];

function schowajMapyFizycznie() {
  document.querySelectorAll('.leaflet-container').forEach(m => {
    if (!m.parentNode) return;
    const znacznik = document.createComment('mapa schowana na czas okna');
    m.parentNode.replaceChild(znacznik, m);
    schowaneMapy.push([m, znacznik]);
  });
}

function przywrocMapy() {
  const doPrzywrocenia = schowaneMapy;
  schowaneMapy = [];
  doPrzywrocenia.forEach(([m, znacznik]) => {
    if (znacznik.parentNode && document.contains(znacznik)) {
      znacznik.parentNode.replaceChild(m, znacznik);
    }
  });
}

function odswiezZnacznikOkna() {
  const warstwy = ['okno-tlo', 'pytanie-tlo'].map(id => document.getElementById(id));
  const otwarte = warstwy.some(w => w && !w.classList.contains('ukryty'));
  document.body.classList.toggle('okno-otwarte', otwarte);

  // KOLEJNOSC MA ZNACZENIE: przy zamykaniu mapy najpierw wracaja do dokumentu,
  // a dopiero potem zdejmujemy im style — querySelectorAll nie widzi elementow
  // wyjetych z drzewa i bez tego mapa wracalaby na ekran nadal niewidoczna.
  if (!otwarte) przywrocMapy();

  document.querySelectorAll('.leaflet-container, .mapa').forEach(m => {
    if (otwarte) {
      m.style.setProperty('visibility', 'hidden', 'important');
      m.style.setProperty('z-index', '0', 'important');
    } else {
      m.style.removeProperty('visibility');
      m.style.removeProperty('z-index');
    }
  });
  // Ostatnia, fizyczna linia obrony: na czas okna mapa jest WYJETA z dokumentu.
  // Element, ktorego nie ma w drzewie, nie maluje sie nigdzie — niezaleznie od
  // z-index, arkuszy, rozszerzen przegladarki i bledow kompozytora.
  if (otwarte) schowajMapyFizycznie();
  warstwy.forEach((w, i) => {
    if (!w) return;
    // Sam z-index. Inline 'position:fixed' bylo tu zbedne (arkusz i tak je daje),
    // a pasuje do wzorca, ktorym blokery nakladek wycinaja elementy:
    // div[style*="position: fixed"]{display:none!important}. Szkoda ryzykowac.
    w.style.setProperty('z-index', String(Number(NAJWYZSZY_ZINDEX) - 10 + i), 'important');
  });
  // Toasty i kółko „pracuję" mają stać NAD oknem — dostają jeszcze wyżej.
  const kom = document.getElementById('komunikaty');
  const zaj = document.getElementById('zajetosc');
  if (kom) kom.style.setProperty('z-index', NAJWYZSZY_ZINDEX, 'important');
  if (zaj) zaj.style.setProperty('z-index', NAJWYZSZY_ZINDEX, 'important');

  if (!otwarte && window.Mapa && Mapa.odswiezWszystkie) Mapa.odswiezWszystkie();
  // Nowa wersja czekala na zamkniecie okna — teraz juz mozna.
  if (!otwarte) setTimeout(sprobujZaleglegoPrzeladowania, 0);
}

/* Pytanie "na pewno?" rysuje sie w OSOBNEJ warstwie, nad zwyklym oknem.
   Kiedy korzystalo z tego samego okna co formularze, zadanie pytania
   nadpisywalo formularz, a odpowiedz — obojetnie ktora — zamykala wszystko.
   Kierowca kasujacy jedno rozmazane zdjecie tracil komplet dowodow dostawy. */
/* opcje: { tak, nie, groznie, html }. Nazwy przyciskow bywaja wazniejsze od
   pytania — „Zglos niezgodnosc" i „Popraw numer" mowia kierowcy pod rampa
   znacznie wiecej niz „Tak" i „Nie". groznie maluje potwierdzenie na czerwono. */
function potwierdz(pytanie, opis, opcje) {
  opcje = opcje || {};
  return new Promise(zwroc => {
    const tlo = document.getElementById('pytanie-tlo');
    document.getElementById('pytanie-tytul').textContent = pytanie || 'Na pewno?';
    document.getElementById('pytanie-tresc').innerHTML =
      opis ? `<p class="slaby">${opcje.html ? opis : escHtml(opis)}</p>`
           : '<p class="slaby">Na pewno?</p>';

    const stopka = document.getElementById('pytanie-stopka');
    stopka.innerHTML = '';
    const zakoncz = (odpowiedz) => {
      tlo.classList.add('ukryty');
      odswiezZnacznikOkna();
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
    odswiezZnacznikOkna();
    (stopka.lastChild || {}).focus?.();
  });
}

/* ------------------------------------------------------------ adres danych */

/* Gdzie szukać danych (D33, wzór: GK Flota).

   Aplikacja stoi w dwóch miejscach naraz i to jest celowe:
   — otwarta z programu (biuro, firmowe wifi, tunel) → dane są pod tym samym
     adresem, API_BAZA jest pusta i wszystko idzie ścieżkami względnymi;
   — otwarta ze stałego adresu na GitHub Pages → tam leży sam wygląd,
     a dane obsługuje komputer w biurze pod adresem tunelu. Ten adres zmienia
     się po każdym uruchomieniu programu, więc NIE jest wpisany w kod —
     aplikacja czyta go z pliku adres.json leżącego obok niej, a program
     w biurze sam go tam aktualizuje.

   Po co: przeglądarka wiąże kolejkę niewysłanych zdjęć, zapisane logowanie
   i pamięć offline z ADRESEM strony. Wchodząc wprost pod zmienny adres tunelu,
   kierowca po każdym restarcie programu zostawiałby podpisy z rampy pod
   starym adresem, bez drogi powrotu. Stały front to rozwiązuje.             */
let API_BAZA = '';
let _adresWDrodze = null;
let _stronaZProgramu = false;      // adres.json = 404: stronę wydał sam program
let _ostatnioSprawdzonoAdres = 0;
const ODSTEP_SPRAWDZANIA_ADRESU = 30000;

/* Ustalenie adresu danych jest WARUNKIEM każdego zapytania, nie krokiem
   startowym obok nich: formularz logowania działa od pierwszej chwili, a odczyt
   adres.json trwa. Kto pierwszy potrzebuje adresu, ten go ustala, reszta czeka
   na ten sam wynik. */
function adresDanychGotowy() {
  if (!_adresWDrodze) _adresWDrodze = ustalBazeApi();
  return _adresWDrodze;
}

/* adres.json: opis z polem api | 'brak' (404 — nie jesteśmy na Pages)
   | null (nie wiadomo, np. brak zasięgu). no-store i znacznik czasu, bo to
   jedyny plik, który MUSI być świeży — także w pamięci serwerów GitHuba. */
async function czytajPlikAdresu() {
  try {
    const odp = await fetchZLimitem('adres.json?t=' + Date.now(), { cache: 'no-store' }, LIMIT_ADRESU_MS);
    if (odp.status === 404) return 'brak';
    if (!odp.ok) return null;
    const opis = await odp.json();
    return (opis && opis.api) ? opis : null;
  } catch (e) { return null; }
}

function ustawBazeApi(opis, zrodlo) {
  API_BAZA = String(opis.api).replace(/\/+$/, '');
  stan.adresDanych = Object.assign({}, opis, { zrodlo });
  if (zrodlo === 'plik') Kolejka.zapamietaj('adres-api', opis).catch(() => {});
}

async function ustalBazeApi() {
  _ostatnioSprawdzonoAdres = Date.now();
  const opis = await czytajPlikAdresu();
  if (opis === 'brak') { _stronaZProgramu = true; return; }
  if (opis) { ustawBazeApi(opis, 'plik'); return; }
  // Pliku nie dało się przeczytać — zwykle brak zasięgu na Pages. Zapamiętany
  // adres istnieje wyłącznie w pamięci TEGO adresu strony i zapisała go tylko
  // wcześniejsza udana próba, więc nie ma czego pomylić. Bierzemy ostatni
  // znany, żeby aplikacja wstała i przyjęła zapisy do kolejki.
  let zapisany = null;
  try { zapisany = await Kolejka.przypomnij('adres-api'); } catch (e) { /* trudno */ }
  if (zapisany && zapisany.api) ustawBazeApi(zapisany, 'pamiec');
}

/* Program w biurze dostał nowy adres tunelu (restart, zerwany tunel).
   Telefon dowiaduje się o tym przy błędzie sieci: czyta adres.json jeszcze
   raz (najwyżej co 30 s, żeby telefon bez zasięgu nie młócił GitHuba)
   i przełącza się BEZ przeładowania — kolejka zapisów zostaje, bo leży pod
   tym samym adresem strony. Zwraca true, gdy adres się zmienił. */
async function odswiezAdresDanych(wymus) {
  if (_stronaZProgramu) return false;
  if (!wymus && Date.now() - _ostatnioSprawdzonoAdres < ODSTEP_SPRAWDZANIA_ADRESU) return false;
  _ostatnioSprawdzonoAdres = Date.now();
  const opis = await czytajPlikAdresu();
  if (opis === 'brak') { _stronaZProgramu = true; return false; }
  if (!opis) return false;
  const nowy = String(opis.api).replace(/\/+$/, '');
  if (nowy === API_BAZA) return false;
  ustawBazeApi(opis, 'plik');
  return true;
}

/* Pełny adres danych — dla miejsc, w których przeglądarka idzie sama
   (src obrazka, link do pobrania CSV), a nie przez fetch. */
function adresDanych(sciezka) { return API_BAZA + sciezka; }

/* Adres samej aplikacji: na Pages https://…github.io/gk-panel-aplikacje/trasy/,
   z programu http://…:8770/. Na niego wraca kierowca z GK Flota („Moje auto”). */
function adresAplikacji() { return new URL('./', location.href).href; }

/* Martwy tunel daje albo błąd sieci (nie ma już takiego adresu, TLS, DNS),
   albo stronę błędu Cloudflare 530/1033 — 502, gdy tunel stoi, a program nie. */
const KODY_MARTWEGO_TUNELU = [502, 530];

/* Limity czasu zapytań (etap 3, recenzja 2026-11-09 W7). „Wifi jest, internetu brak” zawieszało dotąd ekran
   i logowanie na minuty: fetch bez limitu czeka, aż system zerwie połączenie. Limit liczy się do nagłówków
   odpowiedzi; po jego upływie zapytanie kończy się błędem `przekroczonoCzas`, który wszędzie znaczy to samo co
   brak połączenia (odczyt z pamięci urządzenia, zapis do kolejki, logowanie hasłem bez sieci) i NIGDY nie jest
   błędem zapisu: do MAKS_PROB liczą się tylko odmowy, które program sam odesłał w odpowiedzi na /api/sync.
   Odczyty 10 s, logowanie 12 s. Zapisy dłużej (30 s): po limicie nie wiadomo, czy program zdążył zapis przyjąć,
   a krótki limit zachęcałby do podwójnych zapisów. Zdjęcia i podpisy (duże ciało, głównie /api/sync) — limit
   rośnie z rozmiarem, żeby 6 MB zdjęć na słabym LTE nie przepadało w pół drogi. */
const LIMIT_ZAPYTANIA_MS = 10 * 1000;
const LIMIT_LOGOWANIA_MS = 12 * 1000;
const LIMIT_ADRESU_MS = 6 * 1000;
const LIMIT_ZAPISU_MS = 30 * 1000;
const LIMIT_SYNCHRONIZACJI_MS = 15 * 1000;       // podstawa dla /api/sync i zapisów z załącznikami
const LIMIT_DLUGIEJ_OPERACJI_MS = 120 * 1000;     // import, geokodowanie, trasa po drogach, poczta, Panel, Flota
const LIMIT_NAJDLUZSZY_MS = 180 * 1000;
const DLUGIE_OPERACJE = /^\/api\/(import\/|klienci\/plik-|czyszczenie-tras|kopie\/teraz|poczta\/|ikol\/|flotex\/|konta-gk\/|eksport\/token|trasy\/\d+\/(optymalizuj|przebieg|kopiuj|szablon)|lokalizacje\/\d+\/geokoduj|klienci\/\d+\/geokoduj)/;
const CIEZKIE_ODCZYTY = /^\/api\/(raporty|pozycje|pulpit|szukaj|tablica|zalegle|braki|ikol\/|flotex\/|pages\/|kopie|odrzucone|aplikacje-gk)|\/historia$/;

function limitCzasuZapytania(sciezka, opcje) {
  const s = String(sciezka).split('?')[0];
  const metoda = String((opcje && opcje.method) || 'GET').toUpperCase();
  if (s === '/api/logowanie') return LIMIT_LOGOWANIA_MS;
  if (metoda === 'GET' || metoda === 'HEAD') return CIEZKIE_ODCZYTY.test(s) ? LIMIT_ZAPISU_MS : LIMIT_ZAPYTANIA_MS;
  if (DLUGIE_OPERACJE.test(s)) return LIMIT_DLUGIEJ_OPERACJI_MS;
  const rozmiar = opcje && typeof opcje.body === 'string' ? opcje.body.length : 0;
  if (rozmiar > 64 * 1024) {
    return Math.min(LIMIT_NAJDLUZSZY_MS, LIMIT_SYNCHRONIZACJI_MS + Math.ceil(rozmiar / 20000) * 1000);
  }
  return s === '/api/sync' ? LIMIT_SYNCHRONIZACJI_MS : LIMIT_ZAPISU_MS;
}

function fetchZLimitem(adres, opcje, limitMs) {
  if (!limitMs || typeof AbortController === 'undefined') return fetch(adres, opcje);
  const przerwanie = new AbortController();
  let uplynal = false;
  const zegar = setTimeout(() => { uplynal = true; przerwanie.abort(); }, limitMs);
  return fetch(adres, Object.assign({}, opcje, { signal: przerwanie.signal })).then(odp => {
    clearTimeout(zegar);
    return odp;
  }, e => {
    clearTimeout(zegar);
    if (!uplynal) throw e;
    const blad = new Error('Program nie odpowiedział w ciągu ' + Math.round(limitMs / 1000) + ' s.');
    blad.name = 'TimeoutError';
    blad.przekroczonoCzas = true;
    throw blad;
  });
}

/* fetch do programu w biurze. Przy błędzie sieci sprawdza, czy program nie
   dostał nowego adresu — i jeśli tak, ponawia zapytanie JEDEN raz pod nowym.
   Ponowienie jest bezpieczne: zapisy z kolejki mają swój numer (uuid). */
async function pobierz(sciezka, opcje) {
  await adresDanychGotowy();
  const limit = limitCzasuZapytania(sciezka, opcje);
  let odp;
  try {
    try {
      odp = await fetchZLimitem(API_BAZA + sciezka, opcje, limit);
    } catch (e) {
      if (!await odswiezAdresDanych()) throw e;
      odp = await fetchZLimitem(API_BAZA + sciezka, opcje, limit);
    }
    if (KODY_MARTWEGO_TUNELU.indexOf(odp.status) >= 0 && await odswiezAdresDanych()) {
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

/* B2 (2026-10-16, jak hala.js → Hala.pasekPolaczenia): telefon ma sieć, a program
   w biurze (albo tunel) nie odpowiada — pasek mówi „Brak połączenia z serwerem”,
   a nie milczy jak przy „wszystko wysłane”. Dawniej pasek patrzył tylko na
   navigator.onLine. Stan bierze się z KAŻDEGO zapytania do programu. */
function oznaczSerwer(odpowiada) {
  // Bardzo wczesny start (i wycinki app.js w testach) nie ma jeszcze stanu ani paska.
  if (typeof stan === 'undefined' || typeof odswiezPasekPolaczenia !== 'function') return;
  const brak = !odpowiada && navigator.onLine;
  if (stan.bezSerwera === brak) return;
  stan.bezSerwera = brak;
  odswiezPasekPolaczenia();
}

/* ------------------------------------------------------------- serwer API */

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
   (zaproszenia, linki z kluczem, stan tunelu, kopii i alarmów, wyszukiwanie),
   ani odpowiedzi ponad 2 MB. Sekretów serwer i tak nie oddaje (same flagi
   „ustawiony”).                                                              */
const PAMIEC_ODPOWIEDZI = 'odp:';
const MAKS_ODPOWIEDZI = 2 * 1024 * 1024;        // znaków JSON-a
const MAKS_ODPOWIEDZI_OSOBY = 300;
const BEZ_PAMIECI = /^\/api\/(zyje|zdarzenia|push\/|zaproszenie|pages\/|kopia|kopie|alarmy|blokady|gk\/|eksport|szukaj|raporty\/podpowiedz|raporty\/podzial|ikol\/|rcp\/|kamery|personalizacja|portfel\/)|\/mapa-link$/;
// portfel (28.12): obroty i marże klientów nie zostają w pamięci urządzenia.
// personalizacja (11.12, jak GK Flota): stara kopia odpowiedzi cofnęłaby wygląd zmieniony w urządzeniu — bez programu zostaje kopia wyglądu.
const KODY_BEZ_PROGRAMU = [502, 503, 504, 530];
const ODSTEP_PROBY_PROGRAMU_MS = 30 * 1000;

const bezProgramu = { od: '', daneZ: '', proba: 0, zapisow: 0, ostatniSukces: '' };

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
  // Po limicie czasu nie wiadomo, czy program zdążył zapis przyjąć — nie mówimy „nie zapisano”, tylko
  // „sprawdź”. Zapis biura z numerem operacji (zapisBiura) i tak trafia wtedy do kolejki i jest bezpieczny.
  const nieWiadomo = !!(e && e.przekroczonoCzas);
  const blad = new Error(nieWiadomo
    ? 'Program w biurze nie odpowiedział na czas — nie wiem, czy zmiana doszła. '
      + 'Odśwież ekran i sprawdź, zanim zapiszesz jeszcze raz.'
    : 'Brak połączenia z programem w biurze — nie zapisano. Spróbuj ponownie, gdy połączenie wróci.');
  blad.bezPolaczenia = true;
  if (nieWiadomo) blad.przekroczonoCzas = true;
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
  const czekalo = zapisyBiura.ile || 0;
  pokazWstegeBezProgramu(true, czekalo);
  // Po powrocie programu (np. po aktualizacji serwera, 2–5 min) czekające zapisy idą same, a ekran odświeża się sam,
  // gdy nikt nic nie pisze w oknie ani w formularzu: wstęga mówi „Połączenie wróciło — dane odświeżone” i po kilku
  // sekundach znika sama. Przy otwartym oknie z formularzem zostaje wstęga z przyciskiem „Odśwież dane”.
  Promise.resolve(wyslijZapisyBiura()).then(() => {
    if (bezProgramu.od || typeof moznaPrzeladowac !== 'function' || !moznaPrzeladowac()) return;
    const wstega = document.getElementById('wstega-bez-programu');
    if (!wstega || !/wróciło/.test(wstega.textContent)) return;
    const wyslano = Math.max(0, czekalo - (zapisyBiura.ile || 0));
    wstega.className = 'wstega ok';
    wstega.textContent = 'Połączenie wróciło — dane odświeżone' + (wyslano
      ? `, wysłano ${wyslano} ${odmiana(wyslano, 'zapis', 'zapisy', 'zapisów')}` : '');
    odswiezEkran();
    setTimeout(() => { if (wstega.parentNode && !bezProgramu.od) wstega.remove(); }, 6000);
  }).catch(() => { /* ręczny przycisk zostaje */ });
}

async function sprobujProgram() {
  try {
    const odp = await pobierz('/api/zyje', { cache: 'no-store' });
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

function pokazWstegeBezProgramu(wrocil, czekalo) {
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
    wstega.innerHTML = 'Połączenie z programem wróciło'
      + (czekalo ? `, czekające zapisy (${czekalo}) idą same` : '') + '. '
      + '<button class="glowny maly" id="btn-odswiez-dane">Odśwież dane</button>';
    wstega.querySelector('#btn-odswiez-dane').onclick = () => { wstega.remove(); odswiezEkran(); };
    return;
  }
  wstega.className = 'wstega uwaga';
  const czeka = zapisyBiura.ile
    ? `czeka na wysłanie: ${zapisyBiura.ile}. ` : 'część zmian zapiszesz w tym komputerze. ';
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

/* Odcisk PLANU trasy (2026-11-26): pola, które zmienia praca kierowcy i liczy program (status punktów, dowody, zamknięcia,
   zatwierdzenia, start/koniec, licznik, szacunek, stan auta z GK Flota), nie wchodzą do porównania. Edycja biura z kolejki
   (godzina okna, kolejność, auto) nie staje już w „konflikcie” tylko dlatego, że kierowca w tym czasie zamknął inny punkt.
   To, czego biuro nie może zrobić na zamkniętym punkcie (usunąć, przenieść), odrzuca serwer — wraca jako „Program nie przyjął”. */
const POLA_POSTEPU_TRASY = ['status', 'start_o', 'koniec_o', 'koniec_klik', 'zmieniono', 'przypomniano', 'licznik',
  'szacunek', 'flotex', 'uwagi_trasy', 'ile_uwag',
  // drogi płatne i opis auta (14.12.2026): wybór ma własny zapis (/drogi), a km i opis liczy serwer — nie są planem z formularza,
  // a pominięte tu nie zmieniają odcisku zapisów biura czekających w kolejce od przed aktualizacji (brak fałszywych konfliktów)
  'drogi_platne', 'platne_km', 'droga_auta', 'drogi_do_sprawdzenia', 'drogi_odcisk', 'drogi_sprawdz',
  // wizyty IKOL (14.12.2026, G): liczy serwer z pozycji lokalizatora — to nie plan z formularza
  'ikol_przebieg',
  // „Załadowane” z magazynu (18.12.2026): przynosi program z Panelu — to nie plan z formularza
  'zaladowane'];
const POLA_POSTEPU_PUNKTU = ['status', 'powod', 'notatka', 'odebral', 'zamkniete_o', 'lat', 'lon', 'mapa_lat', 'mapa_lon',
  'ile_zalacznikow', 'zalaczniki', 'przyjete_auto', 'zamkniete_auto_o', 'zamkniete_auto', 'otwarto_o', 'numer_kierowcy',
  'zaladowano_o', 'zaladunek_zgodny', 'zaladunek_prob', 'zamknal', 'do_przyjecia', 'przyjal', 'przyjeto_o', 'zwrot_powod',
  'zwrocono_o', 'eta', 'spoznienie', 'za_wczesnie', 'przerwa_przed', 'eta_dni',
  // sprawdzanie płyt i „Zabrane” (2026-12-07): zaznaczenie w telefonie to postęp kierowcy, nie zmiana planu
  'plyty_sprawdzone', 'plyty_sprawdzone_o', 'plyty_sprawdzil', 'zabrane_o', 'zabral', 'plyty_sprawdzil_imie', 'zabral_imie',
  // „Załaduję później” i notatka pozycji (2026-12-10) — też postęp kierowcy
  'zaladuje_pozniej_o', 'notatka_zaladunku',
  // punkt bazy bez towaru (21.12.2026) — liczy serwer z punktu, nie osobna zmiana planu
  'baza_bez_towaru',
  // kiedy auto było przy punkcie wg IKOL (14.12.2026, G) — liczy serwer, nie zmiana planu
  'ikol_od', 'ikol_do', 'ikol_stan'];
function planTrasy(dane) {
  if (!dane || typeof dane !== 'object' || Array.isArray(dane)) return dane;
  const bez = (obiekt, pola) => {
    const kopia = Object.assign({}, obiekt);
    pola.forEach(p => { delete kopia[p]; });
    return kopia;
  };
  const plan = bez(dane, POLA_POSTEPU_TRASY);
  if (Array.isArray(dane.przystanki)) plan.przystanki = dane.przystanki.map(p => (p && typeof p === 'object') ? bez(p, POLA_POSTEPU_PUNKTU) : p);
  return plan;
}

/* Odcisk źródła zapisu biura: `rodzaj` 'plan' = sam plan trasy (planTrasy); brak rodzaju (zapis sprzed tej zmiany,
   już w kolejce) — cała odpowiedź jak dotąd, żeby stary wpis porównywał się tak samo, jak go zapamiętano. */
const WZOR_TRASY = /^\/api\/trasy\/\d+$/;
function rodzajOdcisku(sciezka) { return WZOR_TRASY.test(String(sciezka || '')) ? 'plan' : ''; }
/* Rodzaj 'punkt:<id>' (recenzja 5.12, T7): „Zatwierdź” i „Zwróć” dotyczą JEDNEJ dostawy — liczy się to, co biuro
   oglądało: stan, chwila zamknięcia i liczba dowodów tego punktu w /api/trasy/<id>. Kierowca w czasie aktualizacji serwera
   zamknął punkt jeszcze raz (nowe zdjęcie) → konflikt i decyzja człowieka; zmiany innych punktów konfliktu nie robią. */
/* Nocny test 20.12: nazwa inna niż stanPunktu(t, p) z biuro.js — oba pliki są wspólnym zasięgiem strony, więc tamta funkcja
   (ładowana później) przykrywała tę i „Zatwierdź”/„Zwróć” bez połączenia kończyły się błędem zamiast czekać w kolejce. */
function stanPunktuDoOdcisku(p) {
  return p ? { status: p.status || '', zamkniete_o: p.zamkniete_o || '', ile_zalacznikow: Number(p.ile_zalacznikow) || 0 } : null;
}
function punktZTrasy(rodzaj, dane) {
  const id = Number(String(rodzaj).slice(6));
  return stanPunktuDoOdcisku(((dane && dane.przystanki) || []).find(p => p && Number(p.id) === id));
}
function odciskZrodla(rodzaj, dane) { return odcisk(String(rodzaj || '').startsWith('punkt:') ? punktZTrasy(rodzaj, dane) : rodzaj === 'plan' ? planTrasy(dane) : dane); }

/* Kolejkowanie zapisów biura jest domyślnie włączone — dla biura i administratora. Kierowca nie używa zapisBiura
   (jego zapisy idą przez kolejkę telefonu). Wyłączenie: Moje konto → „Zapisy bez połączenia” (klucz tylko tego urządzenia). */
const USTAWIENIE_ZAPISU_BEZ_POLACZENIA = 'zapis-bez-polaczenia';
function kolejkowanieBiuraWlaczone() {
  // Sprzedaż (15.12, projekt §6): handlowiec i przedstawiciel zapisują w terenie przez tę samą kolejkę (X-GK-Operacja).
  const sprzedawca = typeof tylkoSprzedaz === 'function' && tylkoSprzedaz();
  // Kierowca i podgląd: bez kolejki biura (kierowca ma własną kolejkę telefonu, podgląd niczego nie zapisuje).
  if (!sprzedawca && typeof kontoBiura === 'function' && !kontoBiura()) return false;
  return typeof Pamiec === 'undefined' || Pamiec.czytaj(USTAWIENIE_ZAPISU_BEZ_POLACZENIA) !== '0';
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
  // Opcja „Zapisy bez połączenia” (Moje konto, tylko biuro): wyłączona albo konto kierowcy — zwyczajny zapis, a bez
  // programu komunikat „nie zapisano” (kierowca ma własną kolejkę, synchronizuj).
  if (!kolejkowanieBiuraWlaczone()) return API.zadanie(metoda, sciezka, dane);
  const op = { uuid: numerOperacji(), metoda, sciezka, dane: dane === undefined ? null : dane,
               opis: o.opis || sciezka, uzytkownik: stan.uz ? stan.uz.id : null,
               dodano: new Date().toISOString(), zrodla: [] };
  // Bez zaległych zapisów i z programem — zwyczajnie, od razu. Zaległe zapisy
  // idą pierwsze: kolejność zmian na tym komputerze ma zostać zachowana. Wpis, którego program nie przyjął (op.blad,
  // czeka na „Usuń z listy”), nie jest zaległym zapisem — nigdy już nie wyjdzie, więc nie blokuje następnych
  // (audyt 2026-11-30, T2: jeden taki wpis kierował każdy kolejny zapis do kolejki z fałszywą wstęgą „Bez połączenia”).
  let programNieOdpowiedzial = false;
  if (!bezProgramu.od && !(await zapisyBiuraOsoby()).filter(x => !x.blad).length) {
    try {
      return await API.zadanie(metoda, sciezka, dane, { 'X-GK-Operacja': op.uuid });
    } catch (e) {
      if (!bezPolaczeniaZProgramem(e)) throw e;
      programNieOdpowiedzial = true;
    }
  }
  if (!stan.uz) throw new Error('Zaloguj się ponownie — zapis bez konta nie poczeka');
  // Program nie odpowiedział na zapis: od tej chwili wstęga „Bez połączenia” i próba co kilkanaście sekund — także wtedy,
  // gdy nic nie czytaliśmy (sam zapis, bez zapamiętanej odpowiedzi GET), inaczej zapis czekałby do ręcznego odświeżenia.
  // Zapis, który tylko stanął w kolejce za wcześniejszym (np. konflikt czekający na decyzję), wstęgi nie włącza — program działa.
  if (!bezProgramu.od && programNieOdpowiedzial) pracaBezProgramu(bezProgramu.ostatniSukces || new Date().toISOString());
  for (const z of o.zrodla || []) {
    // Źródło-punkt { sciezka, punkt }: odcisk z tego, co biuro WIDZIAŁO (wiersz „Do zatwierdzenia”, karta punktu), nie
    // z pamięci podręcznej — tej trasy biuro mogło nigdy nie otwierać. Nowa wartość opcjonalnego pola `rodzaj` (T7).
    if (z && typeof z === 'object') {
      if (z.sciezka && z.punkt && z.punkt.id != null) {
        op.zrodla.push({ sciezka: z.sciezka, odcisk: odcisk(stanPunktuDoOdcisku(z.punkt)), rodzaj: 'punkt:' + Number(z.punkt.id) });
      }
      continue;
    }
    const kopia = await odpowiedzZPamieci(z);
    const rodzaj = rodzajOdcisku(z);
    // `rodzaj` to nowe, opcjonalne pole wpisu kolejki — stary wpis bez niego porównuje się jak dotąd.
    op.zrodla.push(rodzaj ? { sciezka: z, odcisk: kopia ? odciskZrodla(rodzaj, kopia.dane) : '', rodzaj }
      : { sciezka: z, odcisk: kopia ? odcisk(kopia.dane) : '' });
  }
  try {
    await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
  } catch (e) {
    // Pamięć urządzenia nie przyjęła zapisu (przerwana transakcja, pełna pamięć, zamknięta baza):
    // mówimy wprost, że zmiana NIE została nigdzie zapisana — zamiast kręcącego się koła albo ciszy.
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
  if (zapisyBiura.wysyla || !stan.uz || !stan.token) return;
  zapisyBiura.wysyla = true;
  try {
    for (const op of await zapisyBiuraOsoby()) {
      if (op.blad) continue;                       // czeka na człowieka, nie blokuje
      // 14.12.2026 (właściciel, F): zapis z konfliktem już nie zatrzymuje kolejki i nie wisi na wstędze — autor dostał
      // jednorazowy komunikat, a wpis leży (bez zmian) do wglądu w Ustawienia → Serwer → Odrzucone zapisy.
      if (op.konflikt) continue;
      if (!op.mimoTo) {
        let zmienione = false;
        let bladZrodla = null;
        for (const z of op.zrodla || []) {
          let teraz;
          try {
            teraz = await API.zadanie('GET', z.sciezka);
          } catch (e) {
            // Program odpowiedział, że źródła już nie ma (404, 410 — np. trasę usunięto). Dawniej wyjątek kończył całą
            // wysyłkę po cichu, przy każdym powrocie programu od nowa — kolejka stała na zawsze (audyt 2026-11-30, T3).
            // Teraz wpis trafia na listę „Program nie przyjął” z powodem, reszta idzie dalej. Inne odmowy (403, 408,
            // 429 — bywają chwilowe, z tunelu albo pośrednika), 5xx i wygasła sesja kończą wysyłkę jak dotąd: wpis czeka.
            if (e && (e.kod === 404 || e.kod === 410)) { bladZrodla = e; break; }
            // Brak połączenia (bez kodu HTTP przy żywym tokenie — 401 czyści token w sesjaWygasla — albo 502/503/504/530):
            // wstęga „Bez połączenia” i próba co kilkanaście sekund, inaczej kolejka czekałaby do ręcznego odświeżenia.
            if (!bezProgramu.od && (bezPolaczeniaZProgramem(e) || (e && !e.kod && stan.token))) {
              pracaBezProgramu(bezProgramu.ostatniSukces || new Date().toISOString());
            }
            throw e;
          }
          if (bezProgramu.od) return;               // odpowiedź z pamięci — programu dalej nie ma
          // Po własnym zapisie z tej kolejki pamiętamy odpowiedź programu (oczekiwane), a odcisk liczymy tym samym
          // rodzajem co wpis — inaczej nasz własny poprzedni zapis wyglądałby na cudzą zmianę.
          // Źródło-punkt porównuje zawsze z tym, co biuro oglądało: własny wcześniejszy zapis z kolejki (zatwierdzenie
          // innego punktu tej trasy) nie zmienia stanu, chwili zamknięcia ani dowodów TEGO punktu.
          const po = String(z.rodzaj || '').startsWith('punkt:') ? undefined : zapisyBiura.oczekiwane[z.sciezka];
          const oczekiwany = po !== undefined ? odciskZrodla(z.rodzaj || '', po) : z.odcisk;
          if (oczekiwany && odciskZrodla(z.rodzaj || '', teraz) !== oczekiwany) zmienione = true;
        }
        if (bladZrodla) {
          op.blad = 'nie da się sprawdzić danych, na których zrobiono zmianę — ' + poLudzku(bladZrodla);
          await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
          zapisNieWszedl();
          continue;
        }
        if (zmienione) {
          op.konflikt = new Date().toISOString();
          await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
          zapisNieWszedl();
          continue;
        }
      }
      try {
        await API.zadanie(op.metoda, op.sciezka, op.dane === null ? undefined : op.dane,
                          { 'X-GK-Operacja': op.uuid });
      } catch (e) {
        if (bezPolaczeniaZProgramem(e) || !e.kod || e.kod >= 500 || e.kod === 401) {
          // Program zniknął w trakcie wysyłania (np. restart w środku kolejki): wracamy do próby co kilkanaście sekund.
          if (!bezProgramu.od && bezPolaczeniaZProgramem(e)) pracaBezProgramu(bezProgramu.ostatniSukces || new Date().toISOString());
          return;
        }
        op.blad = poLudzku(e);
        // 428 = program pyta o zgodę na ryzyko (telefon kierowcy może mieć czekające zapisy). Kod zostaje przy wpisie
        // (nowe, opcjonalne pole), żeby wstęga dała „Wyślij mimo to” — ten sam znacznik mimo_to co okno „Przenieść mimo to?”.
        if (e.kod === 428) op.kod = 428;
        await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
        zapisNieWszedl();
        continue;
      }
      await Kolejka.zapomnij(PAMIEC_ZAPISOW + op.uuid);
      for (const z of op.zrodla || []) {
        try { zapisyBiura.oczekiwane[z.sciezka] = await API.zadanie('GET', z.sciezka); }
        catch (e) { /* sprawdzi następny zapis */ }
      }
    }
  } catch (e) {
    /* program znowu zniknął w trakcie — następna próba przy jego powrocie */
  } finally {
    zapisyBiura.wysyla = false;
    await pokazZapisyBiura();
    // Odpowiedzi „po własnym zapisie” służą tylko wpisom, które czekały razem z nim. Gdy kolejka jest pusta, nikt ich
    // już nie potrzebuje — zostawione porównywałyby zapis zrobiony godziny później ze starym stanem (fałszywy konflikt, T8).
    if (!zapisyBiura.ile) zapisyBiura.oczekiwane = {};
  }
}

/* Odmowa 428 (ryzyko: telefon kierowcy może mieć czekające zapisy — przeniesienie punktu, zaległe) zapisu, który czekał
   w komputerze: można go wysłać jeszcze raz ze zgodą (mimo_to), jak w oknie „Przenieść mimo to?” (audyt 2026-11-30, T9). */
function mimoToPoOdmowie(op) {
  return !!(op && op.blad && op.kod === 428 && op.dane && typeof op.dane === 'object' && !Array.isArray(op.dane));
}

/* 14.12.2026 (właściciel, F): „Nie chcę widzieć odrzuconych zapisów z telefonów nigdzie i nie informować o tym”. Autor
   zapisu na swoim urządzeniu dostaje JEDEN krótki komunikat (bez wstęgi i licznika); wpis zostaje w pamięci urządzenia
   bez zmian, do wglądu w Ustawienia → Serwer → Odrzucone zapisy (Szef Sprzedaży, Menedżer). */
const NAPIS_ZAPIS_NIE_WSZEDL = 'Ten zapis nie wszedł — zrób go jeszcze raz';
function zapisNieWszedl() { komunikat(NAPIS_ZAPIS_NIE_WSZEDL, 'blad'); }

/* Zapisy biura: liczba czekających idzie do wstęgi „bez połączenia” i żółtego paska. Nieprzyjęte (konflikt, odmowa) nie
   są już pokazywane na wierzchu (F, 14.12) — tylko w części „Odrzucone zapisy” (rysujZapisyBiuraOdrzucone). */
async function pokazZapisyBiura() {
  const lista = await zapisyBiuraOsoby().catch(() => []);
  zapisyBiura.lista = lista;
  zapisyBiura.ile = lista.filter(op => !op.blad && !op.konflikt).length;
  // Żółty pasek „czeka na wysłanie” (10.12.2026). typeof: ten blok (API i zapisy biura) działa też sam, bez reszty
  // aplikacji — w stronach testów pracy bez programu (t_bez_programu.kod_api).
  if (typeof odswiezPasekCzeka === 'function') odswiezPasekCzeka();
  if (bezProgramu.od) pokazWstegeBezProgramu(false);
  const stara = document.getElementById('wstega-zapisy-biura');
  if (stara) stara.remove();
}

/* Nieprzyjęte zapisy biura z TEGO komputera — cicha lista w części „Odrzucone zapisy” (bez licznika), z tymi samymi
   decyzjami co dawna wstęga: „Wyślij mimo to” (konflikt, odmowa 428) i „Usuń z listy”. */
async function rysujZapisyBiuraOdrzucone(wstega, poZmianie) {
  if (!wstega) return;
  const sprawy = (await zapisyBiuraOsoby().catch(() => [])).filter(op => op.blad || op.konflikt);
  if (!sprawy.length) { wstega.innerHTML = ''; return; }
  const odswiez = async () => { await pokazZapisyBiura(); await rysujZapisyBiuraOdrzucone(wstega, poZmianie); if (poZmianie) poZmianie(); };
  wstega.innerHTML = sprawy.map(op => op.konflikt
    ? `<div>Nie wysłano „${escHtml(op.opis)}”: w programie ktoś to zmienił, gdy nie było połączenia.
        <button class="maly" data-mimo-to="${escHtml(op.uuid)}">Wyślij mimo to</button>
        <button class="maly" data-porzuc="${escHtml(op.uuid)}">Porzuć</button></div>`
    : `<div>Program nie przyjął „${escHtml(op.opis)}”: ${escHtml(op.blad)}
        ${mimoToPoOdmowie(op) ? `<button class="maly" data-mimo-to-ryzyko="${escHtml(op.uuid)}">Wyślij mimo to</button>` : ''}
        <button class="maly" data-porzuc="${escHtml(op.uuid)}">Usuń z listy</button></div>`)
    .map(h => h.replace('<div>', '<div class="karta scisla male">')).join('');
  wstega.querySelectorAll('[data-mimo-to]').forEach(b => b.onclick = async () => {
    const op = await Kolejka.przypomnij(PAMIEC_ZAPISOW + b.dataset.mimoTo).catch(() => null);
    if (!op) return;
    op.konflikt = '';
    op.mimoTo = true;
    await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
    await wyslijZapisyBiura();
    await odswiez();
  });
  wstega.querySelectorAll('[data-mimo-to-ryzyko]').forEach(b => b.onclick = async () => {
    const op = await Kolejka.przypomnij(PAMIEC_ZAPISOW + b.dataset.mimoToRyzyko).catch(() => null);
    if (!mimoToPoOdmowie(op)) return;
    // Ten sam numer operacji: odmowa 428 nie zapisała go w programie, więc ponowienie ze zgodą wykona zapis raz.
    op.dane = Object.assign({}, op.dane, { mimo_to: true });
    op.blad = '';
    delete op.kod;
    op.mimoTo = true;                  // człowiek zdecydował — bez ponownego porównania źródeł
    await Kolejka.zapamietaj(PAMIEC_ZAPISOW + op.uuid, op);
    await wyslijZapisyBiura();
    await odswiez();
  });
  wstega.querySelectorAll('[data-porzuc]').forEach(b => b.onclick = async () => {
    await Kolejka.zapomnij(PAMIEC_ZAPISOW + b.dataset.porzuc);
    await wyslijZapisyBiura();
    await odswiez();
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
      odp = await pobierz(sciezka, opcje);
    } catch (e) {
      const kopia = metoda === 'GET' ? await odpowiedzZPamieci(sciezka) : null;
      if (kopia) { pracaBezProgramu(kopia.czas); return kopia.dane; }
      throw bladBezProgramu(e, metoda, sciezka);
    }
    if (metoda === 'GET' && KODY_BEZ_PROGRAMU.indexOf(odp.status) >= 0) {
      const kopia = await odpowiedzZPamieci(sciezka);
      if (kopia) { pracaBezProgramu(kopia.czas); return kopia.dane; }
    }
    if (odp.status === 401) { sesjaWygasla(); throw new Error('Sesja wygasła — zaloguj się ponownie'); }
    let wynik = null;
    try { wynik = await odp.json(); } catch (e) { wynik = null; }
    if (!odp.ok) {
      const blad = new Error((wynik && wynik.blad) || `Błąd serwera (${odp.status})`);
      // Kod HTTP jest potrzebny tam, gdzie 409 znaczy „zapytaj i ponów",
      // a nie „nie da się" — np. przy kasowaniu podpisów przez retencję.
      blad.kod = odp.status;
      blad.dane = wynik;          // szczegóły odmowy (np. Sprzedaż 409 {brakuje:[…]}, {duplikaty:[…]})
      throw blad;
    }
    bezProgramu.ostatniSukces = new Date().toISOString();   // „dane z …” we wstędze, gdy pierwszy zapis bez programu nie czytał nic z pamięci
    programOdpowiada();
    if (metoda === 'GET') zapamietajOdpowiedz(sciezka, wynik).catch(() => { /* pamięć to tylko zapas */ });
    return wynik;
  },
  get(s) { return API.zadanie('GET', s); },
  post(s, d) { return API.zadanie('POST', s, d || {}); },
  del(s) { return API.zadanie('DELETE', s); },
};

/* Powiadomienia przy ZAMKNIĘTEJ aplikacji (Web Push) — tak samo jak aplikacje
   hali w Panelu Zarządczym GK. Telefon zapisuje się u serwera push swojej
   przeglądarki (klucz VAPID programu) i oddaje programowi adres subskrypcji.
   Program wysyła pusty push, a sw.js dociąga treść z /api/push/co-nowego.

   Przeglądarki pozwalają na to tylko pod https:// (tunel) albo na localhost —
   pod http://192.168… mówimy o tym wprost, zamiast udawać, że działa.
   „Włączone” trzymamy w tym urządzeniu (Pamiec 'push'): na wspólnym
   telefonie po wylogowaniu subskrypcja przechodzi na następną osobę.        */
const Powiadomienia = {
  mozliwe() {
    return typeof navigator !== 'undefined' && !!navigator.serviceWorker
      && typeof window.PushManager !== 'undefined' && typeof window.Notification !== 'undefined';
  },
  wlaczoneTutaj() { return Pamiec.czytaj('push') === '1'; },
  zapamietaj(wlaczone) {
    // Tryb prywatny: zapis się nie uda — przy następnym wejściu trzeba włączyć jeszcze raz.
    if (wlaczone) Pamiec.zapisz('push', '1'); else Pamiec.usun('push');
  },
  async subskrypcja() {
    if (!this.mozliwe()) return null;
    try {
      const rej = await navigator.serviceWorker.getRegistration();
      return rej ? await rej.pushManager.getSubscription() : null;
    } catch (e) { return null; }
  },
  /* 'niedostepne' (http, stara przeglądarka) | 'zablokowane' | 'wlaczone' | 'wylaczone' */
  async stan() {
    if (!this.mozliwe() || !window.isSecureContext) return 'niedostepne';
    if (Notification.permission === 'denied') return 'zablokowane';
    return (this.wlaczoneTutaj() && await this.subskrypcja()) ? 'wlaczone' : 'wylaczone';
  },
  /* Zgoda przeglądarki i subskrypcja w JEDNYM dotknięciu — przeglądarka pyta
     o zgodę tylko w odpowiedzi na gest człowieka. */
  async wlacz() {
    if (!this.mozliwe() || !window.isSecureContext) {
      throw new Error('Niedostępne tutaj: potrzebny adres https:// (tunel), a na iPhonie '
        + 'aplikacja dodana do ekranu początkowego.');
    }
    if (await Notification.requestPermission() !== 'granted') {
      throw new Error('Powiadomienia są zablokowane — zezwól na nie w ustawieniach przeglądarki '
        + 'dla tej strony i dotknij jeszcze raz.');
    }
    const rej = await navigator.serviceWorker.ready;
    const { klucz } = await API.get('/api/push/klucz');
    let sub = await rej.pushManager.getSubscription();
    if (!sub) {
      sub = await rej.pushManager.subscribe({ userVisibleOnly: true,
                                              applicationServerKey: Powiadomienia.zB64u(klucz) });
    }
    await API.post('/api/push/zapisz', { subskrypcja: sub.toJSON() });
    this.zapamietaj(true);
  },
  async wylacz() {
    const sub = await this.subskrypcja();
    if (sub) {
      try { await API.post('/api/push/wypisz', { endpoint: sub.endpoint }); } catch (e) {
        /* bez sieci — serwer wypisze telefon sam po odpowiedzi 410 */ }
      try { await sub.unsubscribe(); } catch (e) { /* i tak nie wróci */ }
    }
    this.zapamietaj(false);
  },
  /* Po zalogowaniu na telefonie z włączonymi powiadomieniami: subskrypcja
     przechodzi na osobę, która się właśnie zalogowała. */
  async odnow() {
    try {
      if ((jestPodgladem() && !jestPodglademSpedytora()) || !this.wlaczoneTutaj() || !this.mozliwe() || Notification.permission !== 'granted') return;
      const sub = await this.subskrypcja();
      if (sub) await API.post('/api/push/zapisz', { subskrypcja: sub.toJSON() });
    } catch (e) { /* spróbujemy przy następnym logowaniu */ }
  },
  zB64u(t) {
    const b = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - t.length % 4) % 4));
    return Uint8Array.from(b, c => c.charCodeAt(0));
  },
};

/* Jeden przycisk w oknie „Moje konto”: Włącz powiadomienia / Włączone + Wyłącz —
   te same stany i słowa co w GK Flota i w Panelu (STYL-GK §3). */
async function rysujPowiadomienia(pole) {
  if (!pole) return;
  if (jestPodgladem() && !jestPodglademSpedytora()) {       // konto tylko do podglądu nie jest niczyim adresatem (Podgląd Spedycji jest — zadania sprzedaży) — serwer odrzuciłby zapis subskrypcji
    pole.innerHTML = '<p class="konto-drobne">Konto tylko do podglądu — bez powiadomień.</p>';
    return;
  }
  const s = await Powiadomienia.stan();
  pole.innerHTML = s === 'wlaczone'
    ? `<p class="konto-ok">Włączone — także przy zamkniętej aplikacji.</p>
       <button id="btn-push" data-push="wylacz">Wyłącz</button>`
    : s === 'zablokowane'
      ? `<p class="konto-uwaga">Zablokowane — zezwól na powiadomienia w ustawieniach
           przeglądarki dla tej strony.</p>`
      : s === 'niedostepne'
        // 22.12: szare, małe zdanie jak w GK Produkcja (konto.js → trescPowiadomien, .hala-konto-drobne) — to informacja, nie ostrzeżenie.
        ? `<p class="konto-drobne">Niedostępne tutaj: potrzebny adres https:// (tunel —
             zapytaj biuro), a na iPhonie aplikacja dodana do ekranu początkowego
             (iOS 16.4 albo nowszy).</p>`
        // Obrysowany jak w GK Produkcja (P26: w ustawieniach powiadomień nie ma przycisku głównego).
        : `<button id="btn-push" data-push="wlacz">Włącz powiadomienia</button>`;
  const b = pole.querySelector('#btn-push');
  if (b) b.onclick = async () => {
    b.disabled = true;
    try {
      await Powiadomienia[b.dataset.push]();
      komunikat(b.dataset.push === 'wlacz' ? 'Powiadomienia włączone' : 'Powiadomienia wyłączone', 'ok');
    } catch (e) {
      komunikat(poLudzku(e), 'blad');
    }
    rysujPowiadomienia(pole);
  };
}

/* Adres z powiadomienia („#moja”, „#trasa=12”, „#raporty”) → ekran aplikacji. */
function otworzAdres(adres) {
  // Sprzedaż (15.12, projekt §6.15): powiadomienia „#sprzedaz/zamowienia”, „#sprzedaz/zadania”, „#sprzedaz/szanse/<id>”.
  const sp = /^#sprzedaz\/([a-z]+)(?:\/(\d+))?$/.exec(String(adres || ''));
  if (sp && stan.uz && typeof SprzedazUI !== 'undefined') return SprzedazUI.otworzAdres(sp[1], sp[2] ? Number(sp[2]) : null);
  const m = /^#([a-z]+)(?:=(\d+))?$/.exec(String(adres || ''));
  if (!m || !(EKRANY[m[1]] || STARE_EKRANY[m[1]]) || !stan.uz) return false;
  // Push alarmu („#ustawienia”: kopie, tunel, stały adres) prowadził administratora do technicznych ustawień, a biuro do
  // „Ustawień firmy” — po zmianie nazw to Ustawienia → Serwer i Ustawienia → Firma.
  const bezNumeru = m[1] === 'ustawienia' ? { grupa: jestAdministratorem() ? 'serwer' : 'firma' } : {};
  const parametry = m[2] ? { id: Number(m[2]) } : bezNumeru;
  // 18.12: ekran spoza zestawu roli — false, a wołający pokazuje ekran domyślny roli (bez zapytań do serwera).
  const cel = STARE_EKRANY[m[1]] ? STARE_EKRANY[m[1]](parametry)[0] : m[1];
  if (!ekranDozwolony(cel)) return false;
  pokazEkran(m[1], parametry);
  return true;
}

/* 18.12: adres zmieniony ręcznie w otwartej aplikacji (albo przez dotknięcie powiadomienia) — ta sama zasada co przy starcie:
   ekran z zestawu roli albo ekran domyślny; adres czyścimy, żeby odświeżenie nie wracało tam. */
window.addEventListener('hashchange', () => {   // window. — smoke.js (jsc) nie ma globalnego addEventListener (nocny test 20.12)
  const adres = location.hash;
  if (!adres || !stan.uz) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* trudno */ }
  if (!otworzAdres(adres)) pokazEkran(ekranDomyslny());
});

/* Opakowanie na akcje uzytkownika: pokazuje kolo, lapie blad, wypisuje go. */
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

/* Telefon bywa wspólny: w kolejce i na półce odrzuconych leżą też zapisy innych osób (czekają na swojego właściciela).
   Liczymy i pokazujemy tylko te osoby, która jest zalogowana (audyt 2026-11-30, T5/T6). Odrzucony zapis bez właściciela
   (bardzo stary, sprzed pola `uzytkownik`) widzi każdy — nie ma go komu przypisać. */
function zapisyOsoby(lista, idOsoby) {
  return (lista || []).filter(o => o && o.uzytkownik === idOsoby);
}
function odrzuconeOsoby(lista, idOsoby) {
  return (lista || []).filter(o => o && (o.uzytkownik === idOsoby || o.uzytkownik == null));
}
/* Ile WŁASNYCH zapisów zostaje w telefonie po tej wysyłce — tyle mówimy programowi (`w_kolejce`). Dawniej liczyła się
   cała kolejka urządzenia, a program pisał biuru „telefon kierowcy ma N zapisów” także o cudzych zapisach. */
function ileZostajeWTelefonie(paczka, wysylka) {
  return Math.max(0, (paczka || []).length - (wysylka || []).length);
}

async function doKolejki(op, komunikatSukcesu) {
  // Po odrzuconej sesji ekran jest tylko do odczytu: nowe zapisy dopiero po
  // ponownym zalogowaniu (sesjaWygasla). Ślad GPS idzie w tle, bez ludzkiej
  // ręki — po cichu go pomijamy, zamiast straszyć komunikatem co 2 minuty.
  if (stan.sesjaWygasla) {
    if (op.typ === 'pozycje') return null;
    komunikat('Sesja wygasła — zaloguj się ponownie. Nic nie zginęło.', 'blad');
    oknoPonownegoLogowania();
    throw new Error('Sesja wygasła — zaloguj się ponownie');
  }
  // Kto to zapisał. Bez tego kolejka po wylogowaniu przechodzi na następną
  // osobę, która zaloguje się na tym telefonie — serwer odrzuci cudze
  // potwierdzenia, a telefon by je skasował. Czyli utrata pracy kierowcy.
  op.uzytkownik = stan.uz ? stan.uz.id : null;
  try {
    await Kolejka.dodaj(op);
  } catch (e) {
    // Cicha porazka w tym miejscu jest najgorsza z mozliwych: kierowca widzi
    // ptaszka, a podpisu i zdjec nie ma nigdzie. Mowimy wprost i przerywamy.
    komunikat('NIE ZAPISANO. ' + poLudzku(e), 'blad', true);
    Dzwiek.zagraj('blad');
    throw e;
  }
  await odswiezStanSieci();
  if (!stan.online || stan.trybOffline) zarejestrujSyncKolejki();     // D78: przypomnienie po powrocie sieci
  if (komunikatSukcesu) {
    komunikat(stan.online && !stan.trybOffline ? komunikatSukcesu : komunikatSukcesu + ' (wyślę, gdy wróci zasięg)', 'ok');
    // Kluczowy zapis kierowcy („✓ Dostarczone”, załadunek, raport) — krótki dźwięk
    // potwierdzenia, jak w hali; ślad GPS idzie bez komunikatu, więc bez dźwięku.
    Dzwiek.zagraj('sukces');
  }
  synchronizuj();
  return op;
}

async function synchronizuj(cicho = true) {
  // D78: tryb bez połączenia nie ma tokenu — tylko sprawdzamy, czy program wrócił (i logujemy tę osobę jej hasłem z pamięci strony).
  if (stan.trybOffline) { await sprobujWrocicDoSieci(); return; }
  if (stan.synchronizuje || !stan.token || !stan.uz) return;
  // Flagę stawiamy przed pierwszym await. Zdarzenia 'online' i
  // 'visibilitychange' potrafią wypaść w tym samym ticku i bez tego dwie
  // wysyłki ruszyłyby równolegle, dublując zdjęcia.
  stan.synchronizuje = true;
  // Kolejka ze zdjęciami potrafi ważyć megabajty — czytamy ją raz na wysyłkę i podajemy dalej (T12). Po wysłaniu
  // (`wyslano`) stan liczymy od nowa, bo kolejka się zmieniła.
  let cala = null;
  let wyslano = false;
  try {
    // Wysyłamy wyłącznie własne zapisy. Cudze czekają na swojego właściciela.
    cala = await Kolejka.lista();
    const paczka = zapisyOsoby(cala, stan.uz.id);
    if (!paczka.length || !navigator.onLine) return;
    await odswiezStanSieci(cala);
    // Zapis po bledzie serwera czeka swoj odstep (`nast`), a razem z nim to, co dotyczy tego samego punktu albo
    // trasy — inaczej kolejny zapis tego punktu ("najpierw zaladunek") zuzywalby proby. Reczne "Wyslij" (nie cicho)
    // ponawia od razu.
    const teraz = Date.now();
    const wstrzymane = new Set();
    const gotowe = [];
    for (const o of paczka) {
      const klucz = o.przystanek ? 'p' + o.przystanek : (o.trasa ? 't' + o.trasa : '');
      if (cicho && o.nast && o.nast > teraz) { if (klucz) wstrzymane.add(klucz); continue; }
      if (cicho && klucz && wstrzymane.has(klucz)) continue;
      gotowe.push(o);
    }
    if (!gotowe.length) return;
    // Paczke dobieramy wedlug wagi, a nie liczby. Dwanascie potwierdzen bez
    // zdjec wazy tyle co nic, ale dwanascie ze zdjeciami przekroczyloby limit
    // serwera i utknelyby na zawsze.
    const LIMIT = 6 * 1024 * 1024;
    const wysylka = [];
    let waga = 0;
    for (const o of gotowe) {
      const czysta = Object.assign({}, o, { dodano: undefined, prob: undefined, nast: undefined, serw: undefined });
      const ile = JSON.stringify(czysta).length;
      if (wysylka.length && waga + ile > LIMIT) break;
      wysylka.push(czysta);
      waga += ile;
      if (wysylka.length >= 12) break;
    }
    // Mówimy serwerowi, ile zapisów zostaje w telefonie — biuro musi odróżnić
    // „kierowca tego nie zrobił" od „zrobił, ale nie ma zasięgu".
    const zostaje = ileZostajeWTelefonie(paczka, wysylka);
    wyslano = true;
    const wynik = await API.post('/api/sync', { operacje: wysylka, w_kolejce: zostaje });
    for (const p of wynik.przyjete) await Kolejka.usun(p.uuid);

    // Nic nie kasujemy po cichu. Zapis, ktorego serwer nie przyjal, laduje
    // na polce odrzuconych — z powodem, do obejrzenia przez czlowieka.
    // Podpis i zdjecia z rampy sa nie do odtworzenia; komunikat znikajacy
    // po pieciu sekundach nie jest wystarczajacym sladem.
    const wgUuid = Object.fromEntries(paczka.map(o => [o.uuid, o]));
    let nieWeszlo = false;               // F (14.12): jeden komunikat autora na wysyłkę, bez wstęgi i licznika
    const mojZapis = op => !stan.uz || op.uzytkownik == null || op.uzytkownik === stan.uz.id;
    for (const o of wynik.odrzucone) {
      const op = wgUuid[o.uuid];
      if (!op) continue;
      if (o.trwaly) {
        await Kolejka.odrzuc(op, o.blad);
        if (mojZapis(op)) nieWeszlo = true;
      } else if (o.serwer) {
        // Blad serwera: zapis zostaje w kolejce, proba NIE liczy sie do MAKS_PROB — tylko dluzszy odstep.
        await Kolejka.oznaczBladSerwera(op, odstepBleduSerwera((op.serw || 0) + 1));
      } else {
        await Kolejka.oznaczProbe(op);
        // po kilku nieudanych probach tez odkladamy, zeby nie krecic sie
        // w kolko i nie dublowac zdjec przy kazdym podejsciu
        if ((op.prob || 0) >= MAKS_PROB) {
          await Kolejka.odrzuc(op, `${o.blad} (nie udało się wysłać ${MAKS_PROB} razy)`);
          if (mojZapis(op)) nieWeszlo = true;
        }
      }
    }
    if (nieWeszlo) zapisNieWszedl();
    if (wynik.przyjete.length && !cicho) {
      const n = wynik.przyjete.length;
      komunikat(`Wysłano ${n} ${odmiana(n, 'zapis', 'zapisy', 'zapisów')}`, 'ok');
    }
    // Zapis odrzucony TRWALE zszedł już z kolejki — reszta idzie od razu, nie dopiero za 25 s (recenzja 2026-11-25, D6).
    const trwaleOdrzucone = wynik.odrzucone.filter(o => o.trwaly && wgUuid[o.uuid]).length;
    if (wynik.przyjete.length || trwaleOdrzucone) {
      const zostalo = await Kolejka.ile();
      if (zostalo) { stan.synchronizuje = false; return synchronizuj(cicho); }
      if (wynik.przyjete.length && EKRANY[stan.ekran] && EKRANY[stan.ekran].poSynchronizacji) EKRANY[stan.ekran].poSynchronizacji();
    }
  } catch (e) {
    if (!cicho) komunikat('Nie udało się wysłać. ' + poLudzku(e), 'blad');
  } finally {
    stan.synchronizuje = false;
    await odswiezStanSieci(wyslano ? null : cala);
  }
}

/* `lista` — kolejka już przeczytana przez wołającego (synchronizuj); bez niej czytamy sami. */
async function odswiezStanSieci(lista) {
  stan.online = navigator.onLine;
  try {
    const wszystkie = Array.isArray(lista) ? lista : await Kolejka.lista();
    const moje = stan.uz ? zapisyOsoby(wszystkie, stan.uz.id) : wszystkie;
    stan.wKolejce = moje.length;
    stan.zdjecWKolejce = moje.reduce((suma, o) => suma + ((o && Array.isArray(o.zdjecia)) ? o.zdjecia.length : 0), 0);
    stan.obceWKolejce = wszystkie.length - moje.length;
    // 14.12.2026 (właściciel, F): odrzuconych zapisów nie liczymy i nie pokazujemy (kropka, pasek połączenia, wstęgi) —
    // leżą bez zmian na półce urządzenia, a autor dostał jednorazowy komunikat przy wysyłce (zapisNieWszedl).
    stan.odrzucone = 0;
    stan.bezPamieci = false;
  } catch (e) {
    // Padnięte IndexedDB (tryb prywatny, zablokowane dane witryny, pełna pamięć)
    // znaczy, że kierowca NIE MA gdzie odłożyć podpisu i zdjęć bez zasięgu. Zamiast
    // wywrócić start aplikacji — ta funkcja leci przed ekranem logowania — mówimy
    // o tym wprost i wpuszczamy do środka (tak samo jak GK Flota, 2026-10-16).
    stan.wKolejce = 0; stan.zdjecWKolejce = 0; stan.obceWKolejce = 0; stan.odrzucone = 0;
    if (!stan.bezPamieci) {
      stan.bezPamieci = true;
      komunikat(`Pamięć ${slowoUrzadzenia('dopelniacz')} nie odpowiada — bez zasięgu nie zapiszę `
        + 'podpisu ani zdjęć. Zamknij i otwórz aplikację jeszcze raz.', 'blad');
    }
  }
  if (!document.getElementById('stan-sieci')) return;
  const znacznik = document.getElementById('znacznik-kolejki');
  if (znacznik) znacznik.innerHTML = stan.wKolejce ? `${ikonka('klepsydra')}${stan.wKolejce}` : '';
  odswiezPasekPolaczenia();
  if (typeof odswiezPasekCzeka === 'function') odswiezPasekCzeka();   // jak wyżej: blok działa też sam w testach
}

/* ------------------------------------------------------------- logowanie */

/* Login osoby tak jak w hubie (login_z_nazwy, GK-KONTA.md §1): małe litery, bez
   polskich znaków, kropki/podkreślenia/myślniki jak spacje, pojedyncze spacje.
   „Krzysztof  Hamrol” = „krzysztof.hamrol” = „krzysztof hamrol”. */
function loginZNazwy(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFKD')
    .replace(/[̀-ͯ]/g, '').replace(/[._-]+/g, ' ').split(/\s+/).filter(Boolean).join(' ');
}

/* Znaczniki urządzenia (D43, GK-KONTA.md §7.2). Po dobrym haśle program daje
   temu urządzeniu znacznik ważny 16 godzin. Od 2026-11-26 (logowanie bez PIN-ów) nie zmienia on już pola logowania
   — służy logowaniu bez sieci (D78, gk-offline.js: weryfikator hasła związany z tym znacznikiem). Trzymamy go
   PER OSOBA (na wspólnym telefonie loguje się kilka osób): mapa login → {z, do}
   w Pamiec 'znaczniki' (przedrostek gk-trasy., klucz i format bez zmian). Klucze po loginZNazwy: wpisane
   imię i nazwisko, login i imię z konta. Wylogowanie znacznika NIE kasuje. Kasuje go „wymagane_haslo”. */
const Znaczniki = {
  wszystkie() {
    try {
      const m = JSON.parse(Pamiec.czytaj('znaczniki') || '{}');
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
    Pamiec.zapisz('znaczniki', JSON.stringify(m));
  },
  zapomnij(ident) {
    const m = this.wszystkie();
    const w = m[loginZNazwy(ident)];
    if (!w) return;
    Object.keys(m).forEach(k => { if ((m[k] || {}).z === w.z) delete m[k]; });
    Pamiec.zapisz('znaczniki', JSON.stringify(m));
  },
};

/* Pole sekretu (STYL-GK §2). Od 2026-11-26 (właściciel: „całkowicie usunąć PIN z logowania”) zawsze „Hasło”,
   pełna klawiatura, do 128 znaków — bez trybu PIN, bez linków „Zaloguj PIN-em/hasłem”. Konto, którego jedynym
   sekretem są cyfry (stare konto tutejsze), wpisuje je tutaj — to jego hasło. Funkcja zostaje (ten sam kształt),
   bo woła ją ekran logowania i okno „Zaloguj się ponownie”. */
function poleSekretu({ ident, sekret, etykieta }) {
  function rysuj() {
    if (etykieta) etykieta.textContent = 'Hasło';
    sekret.inputMode = 'text';
    sekret.maxLength = 128;
    sekret.autocomplete = 'current-password';
    sekret.dataset.tryb = 'haslo';
    return 'haslo';
  }
  if (ident) ident.addEventListener('input', rysuj);
  rysuj();
  return { odswiez: rysuj, tryb: () => 'haslo' };
}

/* Reguły nowego hasła (D43 §7.1) — te same co w programie i w hubie
   (blad_hasla); tu tylko podpowiadamy od razu, serwer sprawdza sam. */
// Hasło: min. 8 znaków, byle nie haslo123 (D46, właściciel 2026-10-08).
function bledyHasla({ stare, nowe, powtorz, nazwa, wymagajStarego }) {
  const b = [];
  stare = String(stare || '').trim(); nowe = String(nowe || '').trim(); powtorz = String(powtorz || '').trim();
  if (wymagajStarego && !stare) b.push('Wpisz obecne hasło.');
  // D46: oczywiste hasło, powtórzony znak, imię i nazwisko wolno — tylko długość i nie hasło startowe.
  // Od 2026-11-26 (logowanie bez PIN-ów) min. 8 dla KAŻDEGO nowego hasła, także kierowcy na koncie tutejszym —
  // jak GK Flota i serwer (sprawdz_dlugosc_pinu). Już nadany krótszy sekret dalej loguje.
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
  // pobierz(), a nie goły fetch pod /api/logowanie: na Pages goły adres pytałby
  // o dane sam GitHub, a ten oddaje stronę „404” w HTML-u — kierowca widziałby
  // „serwer odpowiedział czymś, czego program nie rozumie” przy działającym programie.
  // D43: pole „znacznik” idzie ZAWSZE (null, gdy go nie ma) — po nim program
  // poznaje, że ta wersja umie okno „Ustaw hasło”. Pole „pin” to hasło (nazwa w API bez zmian).
  const zn = Znaczniki.dla(login);
  let odp, wynik;
  try {
    odp = await pobierz('/api/logowanie', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, pin, znacznik: zn ? zn.z : null, offline: !!(gkOffline() && gkOffline().mozliwy()),
                             urzadzenie: navigator.userAgent.slice(0, 110) }),
    });
    if ([502, 503, 504, 530].indexOf(odp.status) >= 0) throw new Error('Brak połączenia z programem w biurze.');
    wynik = await odpowiedzLogowania(odp);
  } catch (e) {
    // D78: brak sieci albo programu w biurze — hasłem bez sieci, gdy ta osoba ma tu ważny znacznik (16 h od hasła).
    const bezSieci = await zalogujBezSieci(login, pin, zn);
    if (bezSieci) return bezSieci;
    throw e;
  }
  if (!odp.ok) {
    const blad = new Error(wynik.blad || 'Nie udało się zalogować');
    blad.kodBledu = wynik.kod || '';
    blad.kod = odp.status;
    // „Logowanie PIN-em wyłączone” (wpisano dawny PIN, kod wymagane_haslo): znacznik tej osoby zapominamy jak dotąd —
    // następne dobre hasło da nowy (i nowy weryfikator do pracy bez sieci).
    if (blad.kodBledu === 'wymagane_haslo') Znaczniki.zapomnij(login);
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
   w docelowe miejsca.” Bez sieci kierowca loguje się swoim HASŁEM (od 2026-11-26 — PIN-ów nie ma; ważny znacznik tego
   telefonu, 16 h od hasła przy sieci; weryfikator „gk-offline-2” z gk-offline.js). Tryb bez połączenia nie ma tokenu —
   synchronizuj nic nie wysyła; zapisy czekają z autorem = ta osoba. Po powrocie sieci: logowanie hasłem z pamięci
   strony (zmienna niżej, nigdy na dysku) i wysyłka JEJ tokenem; po przeładowaniu strony (hasła w pamięci nie ma) —
   ekran logowania z jej imieniem. */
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
  stan.token = '';
  Pamiec.usun('token');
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
        odp = await pobierz('/api/logowanie', { method: 'POST', headers: { 'Content-Type': 'application/json' },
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
      const odp = await pobierz('/api/zyje', { cache: 'no-store' });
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
async function przyjmijLogowanie(odpowiedz, wpisany) {
  const wynik = Object.assign({}, odpowiedz);
  if (wynik.znacznik) Znaczniki.zapamietaj([wpisany, wynik.login, wynik.imie], wynik.znacznik, wynik.znacznik_do);
  delete wynik.znacznik;                     // znacznik nie idzie do profilu w IndexedDB
  delete wynik.offline;                      // weryfikator hasła też nie (D78 — osobny rekord niżej)
  // D78: weryfikator hasła bez sieci dla znacznika tego telefonu (albo żaden — np. hasło startowe; stary rekord znika).
  // Tylko kierowca (telefon w trasie); biuro bez sieci — jak dotąd odczyt z pamięci i kolejka zapisów biura.
  if (gkOffline()) await gkOffline().zapamietaj(Kolejka, wynik, wynik.rola === 'kierowca' ? odpowiedz.offline : null,
                             [wpisany, wynik.login, wynik.imie]).catch(() => {});
  await zakonczBezSieci(null);               // zwykła sesja zastępuje tryb bez sieci
  // Kto był tu ostatnio. Po wygasłej sesji (sesjaWygasla) jego profil
  // i kartoteka celowo zostały w telefonie — przy tej samej osobie to one
  // pozwalają wrócić bez utraty czegokolwiek. INNA osoba nie może jednak
  // dostać cudzej kartoteki (jak przy wylogowaniu). Kolejki nie ruszamy:
  // cudze zapisy czekają na swojego właściciela (synchronizuj je pomija).
  let poprzedni = stan.uz;
  if (!poprzedni) {
    try { poprzedni = await Kolejka.przypomnij('profil'); } catch (e) { poprzedni = null; }
  }
  if (poprzedni && poprzedni.id !== wynik.id) {
    try { await Kolejka.zapomnij('slowniki'); } catch (e) { /* zaraz i tak nadpisze */ }
    stan.klienci = []; stan.pojazdy = []; stan.lokalizacje = []; stan.ustawienia = {};
  }
  stan.token = wynik.token;
  Pamiec.zapisz('token', wynik.token);   // tryb prywatny albo pełna pamięć — zalogowanie i tak ma się udać
  stan.uz = wynik;
  zakonczTrybDoOdczytu();
  await zapomnijOdpowiedzi(wynik.id).catch(() => { /* wejście ważniejsze */ });
  await Kolejka.zapamietaj('profil', wynik);   // zeby jutro wejsc bez zasiegu
  poprosOTrwalaPamiec();
  Powiadomienia.odnow();                       // w tle — logowanie na to nie czeka
  return wynik;
}

async function wyloguj(cicho) {
  if (!cicho) {
    // Także zapisy biura czekające w tym komputerze (zapisBiura) — wyśle je tylko ta sama osoba po ponownym zalogowaniu (T7).
    const biura = (await zapisyBiuraOsoby().catch(() => [])).filter(op => !op.blad).length;
    const czeka = stan.wKolejce + biura;
    if (czeka && !await potwierdz(
      `W kolejce czeka ${czeka} ${odmiana(czeka, 'zapis', 'zapisy', 'zapisów')}`,
      `Zostaną w ${slowoUrzadzenia('miejscownik')} i wyślą się, gdy zalogujesz się ponownie. `
      + 'Nikt inny ich nie wyśle ani nie skasuje. Wylogować?')) return;
    // Razem z wylogowaniem wypisujemy ten telefon z powiadomień TEJ osoby —
    // na wspólnym telefonie następna nie może dostawać cudzych zleceń.
    let endpoint = '';
    try { const sub = await Powiadomienia.subskrypcja(); endpoint = sub ? sub.endpoint : ''; } catch (e) { /* bez push */ }
    try { await API.post('/api/wyloguj', endpoint ? { endpoint } : {}); } catch (e) { /* trudno, i tak wychodzimy */ }
  }
  const ktoWyszedl = stan.uz ? stan.uz.id : null;
  if (kluczOstatniegoEkranu()) Pamiec.usun(kluczOstatniegoEkranu());   // 22.12: po ponownym zalogowaniu — ekran startowy roli
  stan.token = ''; stan.uz = null;
  Pamiec.usun('token');
  zakonczTrybDoOdczytu();
  // 10.12.2026: żółty pasek i kropka „nowe” należą do osoby — po wylogowaniu znikają; kopia listy powiadomień też
  // (jej treść to sprawy firmy, jak kartoteka klientów niżej). Personalizacja zostaje w urządzeniu (to tylko wygląd).
  odswiezPasekCzeka();
  pokazNoweNaDzwonku(false);
  if (ktoWyszedl != null) Kolejka.zapomnij(PAMIEC_POWIADOMIEN + ':' + ktoWyszedl).catch(() => {});
  if (stan.trybOffline) { stan.trybOffline = null; hasloBezSieci = ''; Kolejka.zapomnij('sesja-offline').catch(() => {}); }
  // Kartoteka klientow i profil zostawaly w telefonie po wylogowaniu —
  // bezterminowo, bo nic ich nigdy nie kasowalo. Zgubiony albo oddany telefon
  // oddawal wtedy komus obcemu cala baze odbiorcow firmy.
  // KOLEJKI I ODRZUCONYCH NIE RUSZAMY: to jedyny egzemplarz podpisow i zdjec,
  // ktore czekaja na zasieg.
  try {
    await Kolejka.zapomnij('slowniki');
    await Kolejka.zapomnij('profil');
    await zapomnijOdpowiedzi(null);
  } catch (e) { /* brak pamieci nie moze zatrzymac wylogowania */ }
  stan.klienci = []; stan.pojazdy = []; stan.lokalizacje = []; stan.ustawienia = {};
  // 17.12 (filtry CRM): filtry i podręczne listy Sprzedaży (stan._spFiltrKlientow, _spFiltrZadan z „osoba” = poprzednie konto,
  // _spKlienci z „moj” poprzedniej osoby…) należą do osoby — następna na tym urządzeniu zaczyna od domyślnych.
  Object.keys(stan).forEach(k => { if (k.startsWith('_sp')) delete stan[k]; });
  pokazLogowanie();
}

function pokazLogowanie() {
  // Ekran logowania (start bez sesji, wylogowanie, sesja odrzucona) — wygląd URZĄDZENIA, nie poprzedniej osoby.
  Personalizacja.bezKonta();
  if (typeof zamknijNoweZasady === 'function') zamknijNoweZasady();   // 15.12.2026: okno poprzedniej osoby znika (web/wz.js)
  // 14.12.2026: każde otwarte okno poprzedniej osoby (np. „Ustaw nowe hasło” konta biura) znika razem z nią — inaczej
  // zostawało nad ekranem logowania i nad aplikacją następnej osoby na tym samym urządzeniu. Szkicu formularza NIE kasujemy
  // (zamknijOkno by go usunął): po wygaśnięciu sesji ta sama osoba odzyska wpisane dane po ponownym zalogowaniu.
  const tloOkna = document.getElementById('okno-tlo');
  if (tloOkna && !tloOkna.classList.contains('ukryty')) {
    szkicOkna = '';
    tloOkna.classList.add('ukryty');
    odswiezZnacznikOkna();
  }
  document.getElementById('aplikacja').classList.add('ukryty');
  document.getElementById('ekran-logowania').classList.remove('ukryty');
  document.getElementById('blad-logowania').textContent = '';
  document.getElementById('form-logowania').reset();
  if (stan.poleLogowania) stan.poleLogowania.odswiez();
  pokazInfoKont();
}

/* „Konto zakłada Menedżer albo Szef Sprzedaży w GK Strefa Płyt → Ustawienia → Pracownicy.” (audyt 22.12, B4; STYL-GK §2) — tylko
   gdy konta naprawdę przychodzą z Panelu. Pyta /api/zyje (bez logowania);
   brak odpowiedzi = brak linii, logowanie na to nie czeka. Ta sama odpowiedź
   mówi, czy konta są już w D43 (stan.trybD43, klucz 'd43' w pamięci — bez zmian; pole logowania i tak „Hasło”). */
async function pokazInfoKont() {
  const linia = document.getElementById('info-kont');
  try {
    const odp = await pobierz('/api/zyje');
    const w = odp.ok ? await odp.json() : {};
    if (linia) linia.hidden = !(w && w.konta_z_panelu);
    stan.trybD43 = !!(w && w.d43);
    Pamiec.zapisz('d43', stan.trybD43 ? '1' : '');
  } catch (e) { if (linia) linia.hidden = true; }
  if (stan.poleLogowania) stan.poleLogowania.odswiez();
}

/* Okno „Ustaw hasło” (D43 §7.4, STYL-GK §2): pierwsze logowanie hasłem startowym. Od 2026-11-26 (logowanie bez
   PIN-ów) tylko nowe hasło ×2 — pól PIN-u nie ma. Sesja z logowania służy wyłącznie temu oknu; po zapisie osoba jest
   zalogowana i idzie dalej() — wejście do aplikacji albo powrót do ekranu po „Zaloguj się ponownie”. */
function oknoUstawieniaKonta(u, dalej, bladNaStart) {
  // G1 (9.12, jak GK Flota): konto tutejsze GK Trasy (program podaje zrodlo: '') — hasło działa tylko tutaj.
  const tutejsze = u.zrodlo === '';
  const gdzie = tutejsze ? 'tylko w tej aplikacji' : 'we wszystkich aplikacjach GK';
  okno({
    tytul: 'Ustaw hasło', konto: true,
    tresc: `
      <p class="konto-kto"><b>${escHtml(u.imie)}</b></p>
      <p class="konto-drobne">Hasło startowe działa tylko przy pierwszym logowaniu. ${escHtml(tutejsze ? 'Nowe hasło działa tylko w tej aplikacji.'
        : 'Nowe hasło działa we wszystkich aplikacjach GK — wpiszesz je raz na 16 godzin na tym urządzeniu.')}</p>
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
          const odp = await pobierz('/api/ustaw-konto', {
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

/* Serwer odrzucił sesję (401): zmiana hasła, konto wyłączone w biurze albo
   sesja starsza niż 16 godzin (D74). Dawniej wyloguj(true) — a ono kasuje
   profil i kartotekę, więc kierowca w trasie lądował na pustym ekranie
   logowania i bez zasięgu nie miał już nawet listy punktów.

   Teraz: token znika (i tak nie działa), ale profil, kartoteka i KOLEJKA
   ZOSTAJĄ. Ekran, na którym kierowca był, zostaje — tylko do odczytu, z wstęgą
   „Zaloguj się ponownie”. Ta sama osoba loguje się w okienku i wraca dokładnie
   tam, gdzie była; czekające zapisy wysyłają się same. Inna osoba — jak
   zwykłe logowanie (zaloguj): cudza kartoteka znika, cudze zapisy nie wychodzą. */
function sesjaWygasla() {
  // D78: w trybie bez połączenia tokenu nie ma od początku — 401 znaczy tylko „program już odpowiada”.
  if (stan.trybOffline) { sprobujWrocicDoSieci(); return; }
  stan.token = '';
  Pamiec.usun('token');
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

async function zalogujPonownie(login, pin) {
  const poprzedni = stan.uz ? stan.uz.id : null;
  const ekran = stan.ekran;
  await zaloguj(login, pin);
  await poZalogowaniuPonownie(poprzedni, ekran);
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

/* --------------------------------------------------------------- ekrany */

// Z wielkiej litery, jak role w oknie konta aplikacji hali (STYL-GK §3).
/* Nazwy ról widoczne w Moim koncie (decyzja właściciela 2026-11-19) — kody ról bez zmian. `admin` programu pochodzi z roli
   huba trasy_admin (Szef Sprzedaży) albo admin huba (Menedżer). Uprawnienia te same; nazwę KONTA podaje serwer
   (`etykieta_roli`: „Menedżer” dla Menedżera z Panelu). Bez niej (starszy serwer, profil sprzed zmiany) — ta lista. */
// 15.12.2026 (projekt Sprzedaży §1): rola `biuro` nazywa się dla ludzi „Spedytor” (kod bez zmian); doszły Handlowiec i Przedstawiciel.
const NAZWA_ROLI = { admin: 'Szef Sprzedaży', biuro: 'Spedytor', kierowca: 'Kierowca', podglad: 'Podgląd', prezes: 'Prezes',
                     handlowiec: 'Handlowiec', przedstawiciel: 'Przedstawiciel', podglad_spedytora: 'Podgląd Spedycji' };
function etykietaRoli(u) {
  const nazwa = (u && u.etykieta_roli) || NAZWA_ROLI[u && u.rola] || (u && u.rola) || '';
  // Przegląd 15.12: Spedytor, który jest też Handlowcem (trasy_handlowiec w role_zespolu) — „Spedytor · Handlowiec” w menu.
  if (u && u.rola === 'biuro' && u === stan.uz && funkcjeSprzedazy().includes('handlowiec') && !/Handlowiec/.test(nazwa)) return nazwa + ' · Handlowiec';
  // 16.12: Podgląd Spedycji z funkcją sprzedaży — „Podgląd Spedycji · Handlowiec” (albo „· Przedstawiciel”).
  if (u && u.rola === 'podglad_spedytora' && u === stan.uz) {
    const f = funkcjeSprzedazy();
    const dop = f.includes('handlowiec') ? 'Handlowiec' : f.includes('przedstawiciel') ? 'Przedstawiciel' : '';
    if (dop && nazwa.indexOf(dop) < 0) return nazwa + ' · ' + dop;
  }
  return nazwa;
}

/* Trzy role, dwa progi. 'biuro' to wszystko, co robi sie w biurze; 'administrator'
   to dodatkowo konta i Ustawienia. Kierowca nie widzi ani jednego, ani drugiego. */
// Sprzedaż (15.12): handlowiec i przedstawiciel to nie biuro (osobny widok, jak kierowca).
function jestBiuro() { return stan.uz && ['kierowca', 'handlowiec', 'przedstawiciel'].indexOf(stan.uz.rola) < 0; }

/* Sprzedaż (projekt 15.12.2026, §1): funkcje sprzedaży osoby. Serwer podaje je w polu `sprzedaz` (/api/ja, §6.1);
   bez tego pola (starszy serwer, profil z pamięci) liczymy z roli i `role_zespolu` — ta sama reguła co funkcje_sprzedazy()
   w trasex.py: admin = szef, Prezes i podgląd = odczyt, handlowiec (rola albo trasy_handlowiec w role_zespolu), przedstawiciel. */
function funkcjeSprzedazy() {
  const u = stan.uz;
  if (!u) return [];
  if (Array.isArray(u.sprzedaz)) return u.sprzedaz;                     // /api/ja → sprzedaz (projekt §6.1)
  if (Array.isArray(u.funkcje_sprzedazy)) return u.funkcje_sprzedazy;
  const rz = Array.isArray(u.role_zespolu) ? u.role_zespolu : [];
  const f = [];
  if (u.rola === 'admin') f.push('szef');
  if (u.rola === 'prezes' || u.rola === 'podglad') f.push('odczyt');
  if (u.rola === 'handlowiec' || rz.includes('trasy_handlowiec')) f.push('handlowiec');
  if (u.rola === 'przedstawiciel' || rz.includes('trasy_przedstawiciel')) f.push('przedstawiciel');
  return f;
}
// Konto TYLKO sprzedaży (rola programu handlowiec / przedstawiciel) — osobny widok jak kierowca, bez Pulpitu i Tras.
function jestPrzedstawicielem() { return !!stan.uz && stan.uz.rola === 'przedstawiciel'; }
function jestHandlowcem() { return !!stan.uz && stan.uz.rola === 'handlowiec'; }
function tylkoSprzedaz() { return jestPrzedstawicielem() || jestHandlowcem(); }
// Ekran „Sprzedaż” (pigułki): Szef Sprzedaży, Menedżer, Prezes i konto biura z dodatkową funkcją handlowca (Zbyszek).
function maEkranSprzedazy() {
  return jestAdministratorem() || jestPrezesem() || (!!stan.uz && stan.uz.rola === 'biuro' && funkcjeSprzedazy().includes('handlowiec'))
    || (jestPodglademSpedytora() && funkcjeSprzedazy().some(f => f === 'handlowiec' || f === 'przedstawiciel'));
}
const EKRANY_SPRZEDAWCY = ['dzis', 'zadania', 'szanse', 'wizyty', 'klienci', 'ustawienia', 'dostawyklientow', 'zamowienia', 'kpi', 'portfel'];
// Portfel i finanse (28.12): każda funkcja sprzedaży i kierownictwo; Spedytor i kierowca nie. Serwer egzekwuje to samo (trasy_portfel.py).
function maPortfel() { return tylkoSprzedaz() || maEkranSprzedazy(); }
/* Ekran „KPI” (18.12, zgłoszenie Szefa Sprzedaży): realizację KPI całego zespołu widzą handlowcy, przedstawiciele, Szef Sprzedaży,
   Menedżer, Prezes i Spedytor (biuro, także bez funkcji sprzedaży; Podgląd Spedycji jak Spedytor). Podgląd tras i kierowca — nie.
   Serwer egzekwuje to samo (trasex.py: a_sprz_kpi, _sp_kpi_bez_funkcji). */
function widziKpi() { return tylkoSprzedaz() || (jestBiuro() && !!stan.uz && stan.uz.rola !== 'podglad'); }
function jestAdministratorem() { return stan.uz && stan.uz.rola === 'admin'; }
// Wydanie 5 (17.12): Menedżer (rola admin w Panelu GK) — ta sama rola programu co Szef Sprzedaży, plus flaga z huba. Karta „Serwer GK”.
function jestMenedzerem() { return !!(jestAdministratorem() && stan.uz.menedzer); }
// 21.12 (właściciel): zaawansowane ustawienia serwera (grupa „Serwer”: kopie, dostęp z telefonów, połączenia GK, trasy po
// drogach) — Menedżer i tutejszy administrator spoza GK (konto awaryjne); Szef Sprzedaży nie. Ta sama reguła co
// zarzadza_serwerem() w trasex.py — serwer odmawia 403 niezależnie od tego, co pokazuje ekran.
// Profil zapisany przed tym wydaniem może nie mieć `zrodlo` — wtedy chowamy (pokaże się po /api/ja), nie pokazujemy Szefowi.
function zarzadzaSerwerem() {
  return !!(jestAdministratorem() && (stan.uz.menedzer || (typeof stan.uz.zrodlo === 'string' && stan.uz.zrodlo !== 'gk')));
}
/* Rola „Podgląd tras” (2026-11-16): ogląda plan, niczego nie zmienia. jestBiuro() jest dla niej prawdą (te same ekrany
   do odczytu: Pulpit, Trasy), ale przyciski zmian znikają, a serwer i tak odmawia każdego zapisu (403). Okno
   „hasło biura krótsze niż 8 znaków” dotyczy tylko biura i admina — stąd osobne kontoBiura(). Od 2026-11-26
   (logowanie bez PIN-ów) nowy sekret każdego konta to hasło min. 8 znaków, także kierowcy (jak GK Flota; serwer:
   sprawdz_dlugosc_pinu) — już nadany krótszy sekret dalej loguje. */
/* Prezes (14.12.2026, właściciel): konto z Panelu Zarządczego GK — ogląda to, co Menedżer, pobiera Eksport i pliki z KPI,
   widzi Odrzucone zapisy, niczego nie zmienia. W widoku jest „podglądem” (te same schowane przyciski zmian), z wyjątkami:
   KPI (zakładki Szefa — czytaJakSzef), pliki (mozePobieracPliki), dowody dostaw i karta „Odrzucone zapisy”. Serwer
   egzekwuje to samo (trasex.py: PREZES_ODCZYT, PREZES_ZAPISY). */
function jestPrezesem() { return !!stan.uz && stan.uz.rola === 'prezes'; }
/* Podgląd Spedycji (16.12.2026, właściciel): ekipa sprzedaży poza Spedytorem — widzi to, co Spedytor (Pulpit, Trasy, Zaległe,
   dowody, KPI → Dostawy, Klienci), zmienia tylko numery i zdjęcia WZ; swoją Sprzedaż prowadzi jak Handlowiec/Przedstawiciel.
   W widoku jest „podglądem” (schowane przyciski zmian). Serwer: trasex.py PODGLAD_SPEDYTORA_*, WIDOK_SPEDYTORA. */
function jestPodglademSpedytora() { return !!stan.uz && stan.uz.rola === 'podglad_spedytora'; }
function jestPodgladem() { return !!stan.uz && ['podglad', 'prezes', 'podglad_spedytora'].includes(stan.uz.rola); }
/* Właściciel 19.12 (okno wyboru): Prezes i Podgląd Spedycji oglądają dowody dostawy jak Menedżer (zdjęcia, podpis, wydruk,
   historia klienta) — serwer daje im te odczyty; zwykły Podgląd dalej bez nich. Zmiany i tak zatrzymuje serwer (403). */
function ogladaDowody() { return jestPrezesem() || jestPodglademSpedytora(); }
// Kto ogląda dowody dostaw (zdjęcia, podpis), choć jest „podglądem”: Prezes (14.12) i Podgląd Spedycji (16.12).
function czytaDowody() { return jestPrezesem() || jestPodglademSpedytora(); }
function czytaJakSzef() { return jestAdministratorem() || jestPrezesem(); }
function kontoBiura() { return jestBiuro() && !jestPodgladem(); }
// Podgląd ogląda Pulpit i Trasy; „Ustawienia” ma, ale tylko z grupą Moje konto (Zmień hasło, Wyloguj).
const EKRANY_PODGLADU = ['pulpit', 'trasy', 'trasa', 'ustawienia'];
// 19.12: dawne Statystyki są zakładkami KPI. 21.12 (właściciel): Prezes ogląda „Zaległe dostawy” — sam odczyt, bez przenoszenia
// (ekran chowa zaznaczanie i „Wyznacz nadrobienie” każdemu podglądowi; zapis /api/zalegle/przenies serwer odrzuca 403).
const EKRANY_PREZESA = EKRANY_PODGLADU.concat(['kpi', 'zalegle']);
// Sprzedaż (15.12): Prezes ogląda całą sprzedaż (do odczytu) — ekran Sprzedaż i Klienci (karta z historią kontaktów).
const EKRANY_PODGLADU_SPEDYTORA = EKRANY_PODGLADU.concat(['zalegle', 'klienci', 'raporty', 'zamowienia', 'sprzedaz', 'kpi', 'portfel']);
function ekranyPodgladu() {
  if (jestPodglademSpedytora()) return maEkranSprzedazy() ? EKRANY_PODGLADU_SPEDYTORA      // bez funkcji sprzedaży — bez Sprzedaży i Zamówień
    : EKRANY_PODGLADU_SPEDYTORA.filter(e => e !== 'sprzedaz' && e !== 'zamowienia' && e !== 'portfel');
  return jestPrezesem() ? EKRANY_PREZESA.concat(['sprzedaz', 'klienci', 'portfel']) : EKRANY_PODGLADU;
}

/* 18.12 (przegląd po wydaniu): adres wpisany ręcznie („#moja”, „#dzis”, „#pulpit”…) otwiera tylko ekran z zestawu roli.
   Dawniej Spedytor z „#moja” widział trasę pierwszego kierowcy, a „#dzis” sypało 403 w konsoli. Ekrany kierowcy są tylko
   dla kierowcy, ekrany Handlowca/Przedstawiciela tylko dla nich (Podgląd Spedycji z funkcją sprzedaży ma też „Zamówienia”).
   Jedno źródło bramek dla pokazEkran i otworzAdres; nazwa już po STARE_EKRANY. */
const EKRANY_KIEROWCY = ['moja', 'zaladunek', 'raporty', 'mojeauto'];
const EKRANY_TYLKO_SPRZEDAWCY = ['dzis', 'zadania', 'szanse', 'wizyty', 'dostawyklientow', 'zamowienia'];
function ekranDozwolony(nazwa) {
  const ekran = EKRANY[nazwa];
  if (!ekran || !stan.uz) return false;
  if (jestPodgladem() && !ekranyPodgladu().includes(nazwa)) return false;
  if (tylkoSprzedaz() && !EKRANY_SPRZEDAWCY.includes(nazwa)) return false;
  if (EKRANY_KIEROWCY.includes(nazwa) && (jestBiuro() || tylkoSprzedaz())) return false;
  if (EKRANY_TYLKO_SPRZEDAWCY.includes(nazwa) && !tylkoSprzedaz()
      && !(nazwa === 'zamowienia' && jestPodglademSpedytora() && maEkranSprzedazy())) return false;
  if (ekran.tylkoSprzedaz && !maEkranSprzedazy()) return false;
  if (ekran.widac && !ekran.widac()) return false;
  if (ekran.tylkoBiuro && !jestBiuro()) return false;
  if (ekran.tylkoAdministrator && !jestAdministratorem()) return false;
  return true;
}
// Ekran startowy roli — ten sam, który pokazuje wejście do aplikacji bez adresu.
function ekranDomyslny() { return tylkoSprzedaz() ? 'dzis' : jestBiuro() ? 'pulpit' : 'moja'; }

/* Dolny pasek telefonu: [ekran, ikona, napis] — osobna funkcja (18.12), żeby test w Node sprawdził pasek każdej roli. */
function pozycjeDolnegoPaska(mojeAuto) {
  // D65: najwyżej cztery ekrany + „☰ Więcej” (jak w hali). Kierowca z GK Flota
  // ma „Moje auto” zamiast „Klientów” — Klienci są w menu „Więcej”.
  // Ikony liniowe GKIkony (24 px, currentColor) zamiast emoji — STYL-GK §8.
  // Sprzedaż (projekt 15.12, §4): kierownictwo i konto biura z funkcją handlowca — Pulpit · Trasy · Sprzedaż · KPI
  // (Prezes miał dotąd Statystyki na pasku — są w „Więcej”; Zaległe dostawy Szefa też w „Więcej”). Handlowiec i Przedstawiciel —
  // własny pasek jak kierowca. 18.12 (właściciel): czwarte miejsce każdej z tych ról i Spedytora to „KPI”; Klienci są w „Więcej”.
  // Prezes ma ten sam pasek co Szef (maEkranSprzedazy() obejmuje Prezesa). 19.12: dawne Statystyki to zakładki KPI.
  // 19.12 (właściciel: „paski miały mieć spójne nazwy i kolejność”): pierwsza pozycja to u wszystkich „Pulpit” (STYL-GK §8;
  // Handlowiec i Przedstawiciel — dawne „Dziś”, klucz ekranu 'dzis' bez zmian), KPI zawsze czwarte; Podgląd Spedycji ma pasek
  // Spedytora (czyta jego rolą). Kierowca zostaje przy „Moja trasa” (decyzja właściciela 19.12) i bez KPI.
  const KPI = ['kpi', 'licznik', 'KPI'];
  const biuro = jestBiuro();
  return jestPrzedstawicielem()
    ? [['dzis', 'pulpit', 'Pulpit'], ['wizyty', 'kalendarz', 'Wizyty'], ['szanse', 'trend', 'Szanse'], KPI]
    : jestHandlowcem()
    ? [['dzis', 'pulpit', 'Pulpit'], ['zadania', 'zlecenia', 'Zadania'], ['szanse', 'trend', 'Szanse'], KPI]
    : maEkranSprzedazy()
    ? [['pulpit', 'pulpit', 'Pulpit'], ['trasy', 'mapa', 'Trasy'], ['sprzedaz', 'trend', 'Sprzedaż'], KPI]
    : jestPodglademSpedytora()
    ? [['pulpit', 'pulpit', 'Pulpit'], ['trasy', 'mapa', 'Trasy'], ['zalegle', 'klepsydra', 'Zaległe'], KPI]
    : jestPodgladem()
    ? [['pulpit', 'pulpit', 'Pulpit'], ['trasy', 'mapa', 'Trasy']]
    : biuro
    ? [['pulpit', 'pulpit', 'Pulpit'], ['trasy', 'mapa', 'Trasy'], ['zalegle', 'klepsydra', 'Zaległe'], KPI]
    : [['moja', 'ciezarowka', 'Moja trasa'], ['zaladunek', 'paczka', 'Załadunek'],
       mojeAuto ? ['mojeauto', 'pojazd', 'Moje auto'] : ['klienci', 'firma', 'Klienci'],
       ['raporty', 'raporty', 'Raport']];     // krótko: „Raport pracy” zawijało się w dwa wiersze (ocena UX 2026-11-17)
}

function menuDlaRoli() {
  const biuro = jestBiuro();
  const sprzedawca = tylkoSprzedaz();
  document.querySelectorAll('.tylko-biuro').forEach(e => e.classList.toggle('ukryty', !biuro));
  document.querySelectorAll('.tylko-administrator')
    .forEach(e => e.classList.toggle('ukryty', !jestAdministratorem()));
  // Sprzedaż (15.12): pozycje menu z data-sprzedaz — „panel” (ekran Sprzedaż), „sprzedawca” (handlowiec i przedstawiciel),
  // „handlowiec”, „przedstawiciel”. Handlowiec i przedstawiciel nie widzą Tras ani pozycji kierowcy.
  document.querySelectorAll('.menu [data-sprzedaz]').forEach(e => {
    const dla = e.dataset.sprzedaz;
    const widac = dla === 'panel' ? maEkranSprzedazy() : dla === 'sprzedawca' ? sprzedawca : dla === 'kpi' ? widziKpi() : dla === 'portfel' ? maPortfel()
      : dla === 'handlowiec' ? jestHandlowcem() : dla === 'przedstawiciel' ? jestPrzedstawicielem() : false;
    e.classList.toggle('ukryty', !widac);
  });
  const trasyMenu = document.querySelector('.menu button[data-ekran="trasy"]');
  if (trasyMenu) trasyMenu.classList.toggle('ukryty', sprzedawca);
  document.body.classList.toggle('rola-sprzedaz', sprzedawca);
  // RCP czyta dane z Panelu: konto tylko z tego programu dostałoby 403, więc nie pokazujemy mu pozycji.
  const rcp = document.querySelector('.menu button[data-ekran="rcp"]');
  if (rcp && !(stan.uz && stan.uz.zrodlo === 'gk')) rcp.classList.add('ukryty');
  // Kamery (2026-12-14) — tak samo: obraz idzie z Panelu GK, konto tylko z tego programu dostałoby 403.
  const kam = document.querySelector('.menu button[data-ekran="kamery"]');
  if (kam && !(stan.uz && stan.uz.zrodlo === 'gk')) kam.classList.add('ukryty');
  document.querySelectorAll('.tylko-kierowca').forEach(e => e.classList.toggle('ukryty', biuro || sprzedawca));
  // Arkusz powieksza na telefonie male przyciski kierowcy (style.css, rola-kierowca).
  document.body.classList.toggle('rola-kierowca', !biuro && !sprzedawca);
  // Podgląd tras: w menu tylko Pulpit, Trasy i Ustawienia (Moje konto) — bez Zaległych, Klientów, KPI, szukajki;
  // znacznik na <body> chowa przyciski zmian także tam, gdzie ekran rysuje je dla biura (style.css, rola-podglad).
  document.body.classList.toggle('rola-podglad', jestPodgladem());
  document.body.classList.toggle('oglada-dowody', ogladaDowody());
  // Osobna klasa (nie 'ukryty'), żeby po wylogowaniu podglądu i wejściu biura nic nie zostało schowane.
  document.querySelectorAll('.menu button[data-ekran]').forEach(b =>
    b.classList.toggle('podglad-ukryte', jestPodgladem() && !ekranyPodgladu().includes(b.dataset.ekran)));
  // Jedno pole „Szukaj” w nagłówku (D4) widzi też konto podglądu — to czysty odczyt planu (serwer: PODGLAD_ODCZYT).
  // „Moje auto" otwiera GK Flota — ma sens tylko wtedy, gdy programy są połączone.
  const mojeAuto = !biuro && !sprzedawca && !!(stan.uz && stan.uz.flotex);
  const przyciskAuta = document.getElementById('btn-moje-auto');
  if (przyciskAuta) przyciskAuta.classList.toggle('ukryty', !mojeAuto);
  wpiszWersjeWMenu();

  const dolne = pozycjeDolnegoPaska(mojeAuto);
  const pasek = document.getElementById('pasek-dolny');
  pasek.innerHTML = dolne.map(([e, i, n]) =>
    `<button data-ekran="${e}"><span class="i">${GKIkony.html(i, 24)}</span><span>${n}</span></button>`).join('');
  pasek.querySelectorAll('button').forEach(b =>
    b.onclick = () => pokazEkran(b.dataset.ekran));
  // D65: „☰ Więcej” zawsze ostatnie na dolnym pasku — jak w aplikacjach hali
  // (STYL-GK, D64); otwiera menu boczne z resztą ekranów. ☰ w nagłówku zniknęło.
  pasek.insertAdjacentHTML('beforeend',
    `<button type="button" data-wiecej><span class="i">${GKIkony.html('wiecej', 24)}</span><span>Więcej</span></button>`);
  pasek.querySelector('[data-wiecej]').onclick = otworzMenu;
  zaznaczWiecej();
  odswiezLiczbeWiecej();
  // Sprzedaż (15.12): czerwona liczba zaległych zadań i pilnych szans przy „Sprzedaż” / „Pulpit” (dawne „Dziś”) / „Zadania” — po każdym
  // zalogowaniu liczona od nowa (dolny pasek właśnie powstał bez niej).
  if (typeof SprzedazUI !== 'undefined' && SprzedazUI.liczbyMenu) SprzedazUI.liczbyMenu({ wymus: true });
}

/* 22.12 (spójność z GK Produkcja, powloka.js → sumaPlakietek): „Więcej” na dolnym pasku pokazuje sumę czerwonych liczb pozycji menu,
   których nie ma na pasku (np. „Zadania” Szefa Sprzedaży). Liczby w menu wpisuje kto inny (sprzedaz.js), więc pasek słucha zmian
   menu (MutationObserver) zamiast wołań z każdego miejsca. Pozycje ukryte dla roli się nie liczą. Powyżej 99 — „99+”. */
function sumaPlakietekWiecej() {
  const naPasku = new Set([...document.querySelectorAll('.pasek-dolny button[data-ekran]')].map(b => b.dataset.ekran));
  let suma = 0;
  document.querySelectorAll('.menu button[data-ekran]').forEach(b => {
    if (naPasku.has(b.dataset.ekran) || b.classList.contains('ukryty') || b.classList.contains('podglad-ukryte')) return;
    const l = b.querySelector('.liczba-alarm:not(.uwaga)');
    if (l) suma += String(l.textContent).trim() === '99+' ? 100 : (parseInt(l.textContent, 10) || 0);
  });
  return suma;
}
let _straznikLiczbWiecej = null;
function odswiezLiczbeWiecej() {
  const wiecej = document.querySelector('.pasek-dolny [data-wiecej]');
  if (!wiecej) return;
  const suma = sumaPlakietekWiecej();
  let el = wiecej.querySelector('.liczba-alarm');
  if (!suma) { if (el) el.remove(); }
  else {
    if (!el) { el = document.createElement('span'); el.className = 'liczba-alarm'; wiecej.appendChild(el); }
    el.textContent = suma > 99 ? '99+' : String(suma);
  }
  const menu = document.getElementById('menu');
  if (!_straznikLiczbWiecej && menu && typeof MutationObserver === 'function') {
    _straznikLiczbWiecej = new MutationObserver(() => odswiezLiczbeWiecej());
    _straznikLiczbWiecej.observe(menu, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }
}
/* 22.12 (jak GK Produkcja, hala.css → .hala-menu:has(> .w-wiecej[aria-current])): ekran spoza paska (Ustawienia, Klienci, RCP…) —
   zaznaczone „Więcej” (kreska i pogrubienie jak przy wybranej pozycji). */
function zaznaczWiecej() {
  const pasek = document.getElementById('pasek-dolny');
  const wiecej = pasek && pasek.querySelector('[data-wiecej]');
  if (!wiecej) return;
  wiecej.classList.toggle('wybrany', !!stan.ekran && !pasek.querySelector('button[data-ekran].wybrany'));
}

/* Tytuł ekranu = napis z menu dla zalogowanej roli (ekran może podać go w tytulDla()); bez niej zostaje zwykły tytul. */
function tytulEkranu(ekran) {
  return (ekran && typeof ekran.tytulDla === 'function' && ekran.tytulDla()) || (ekran && ekran.tytul) || '';
}

/* Ekrany, które przeniesiono do innego (stare hasze, push, wstęgi, zakładki): nazwa → funkcja (parametry) → [ekran, parametry].
   Noc 10/11.12.2026 (decyzje właściciela 1 i 5): Wskaźniki i Raporty biura są częściami Statystyk, Administracja — grupami
   Ustawień. 19.12.2026 (właściciel): Statystyki są zakładkami ekranu KPI (wskazniki.js → EKRANY.kpi). Kierowca dalej ma swój
   „Raport pracy” (#raporty z przypomnienia o raporcie). Klucze pamięci i endpointy bez zmian. */
/* Nocne testy 19.12: stary adres Statystyk u roli bez KPI (Podgląd, kierowca) prowadził na KPI, którego pokazEkran odmawia —
   z listy powiadomień i z push nie działo się nic. Teraz ekran startowy roli. */
function doKpi(p, czesc) { return jestBiuro() && widziKpi() ? ['kpi', Object.assign({}, p, { czesc })] : [ekranDomyslny(), {}]; }
const STARE_EKRANY = {
  // Statystyki (11–18.12) → KPI, ta sama część (domyślnie Dostawy, jak w dawnych Statystykach). Kto KPI nie ma
  // (kierowca, Podgląd; Handlowiec i Przedstawiciel jak dotąd) — ekran startowy roli.
  statystyki: p => doKpi(p, (p || {}).czesc || 'dostawy'),
  // „Terminowość planowania” — KPI → Dostawy (od 2026-11-23 była sekcją Raportu pracy, od 11.12 częścią Statystyk).
  planowanie: p => doKpi(p, 'planowanie'),
  wskazniki: p => doKpi(p, 'dostawy'),
  // Raport pracy biura: Szef Sprzedaży i Menedżer — „Godziny i kilometry” (albo „Terminowość planowania”), biuro — „Do sprawdzenia”.
  raporty: p => (jestBiuro()
    ? doKpi(p, (p || {}).sekcja === 'planowanie' ? 'planowanie' : jestAdministratorem() ? 'praca' : 'sprawdzenie')
    : ['raporty', p]),
  // Dawne zakładki Administracji: Pracownicy → Ludzie, Kody QR → Moje konto, Ustawienia → Firma (z sekcją alarmu → Serwer).
  administracja: p => ['ustawienia', Object.assign({}, p, {
    grupa: (p || {}).sekcja ? 'serwer' : GRUPA_ZAKLADKI[(p || {}).zakladka] || 'ludzie' })],
  // Miejsca wyjazdu i Zaproś kierowcę są częściami Ustawień (runda ujednolicenia 11.12): adresy #lokalizacje, #zaproszenie,
  // linki z wstęg i odświeżenie po zapisie (firma.js) otwierają tę część. Bez konta biura — ekran jak dawniej (i tak odmówi).
  lokalizacje: p => (kontoBiura() ? ['ustawienia', Object.assign({}, p, { czesc: 'miejsca' })] : ['lokalizacje', p]),
  zaproszenie: p => (kontoBiura() ? ['ustawienia', Object.assign({}, p, { czesc: 'zaproszenie' })] : ['zaproszenie', p]),
  // 14.12.2026 (F): „Odrzucone zapisy” to cicha część Ustawień → Serwer (Szef Sprzedaży, Menedżer); stare adresy #odrzucone tu.
  odrzucone: p => (czytaJakSzef() ? ['ustawienia', Object.assign({}, p, { czesc: 'odrzucone' })] : ['pulpit', {}]),
};
const GRUPA_ZAKLADKI = { konta: 'ludzie', dane: 'ludzie', kody: 'konto', ustawienia: 'firma' };

/* E6 (2026-11-24): Kalendarz i Zapisane trasy to przełączniki widoków na ekranie Trasy, a Miejsca wyjazdu i Zaproś kierowcę —
   przyciski w Ustawieniach (Firma, Ludzie). Same ekrany i ich adresy (#miesiac, #szablony, #lokalizacje, #zaproszenie, linki
   z push i wstęg) zostają; tu tylko mówimy, którą pozycję menu podświetlić, gdy ekran należy do grupy. */
function pozycjaMenuEkranu(nazwa) {
  if (nazwa === 'miesiac' || nazwa === 'szablony' || nazwa === 'trasa') return 'trasy';   // ekran trasy (także nowej) — podświetlone „Trasy” (zrzuty Mac 17.12)
  if (nazwa === 'lokalizacje' || nazwa === 'zaproszenie') return 'ustawienia';
  return nazwa;
}

async function pokazEkran(nazwa, parametry) {
  // Dymek „i” (jak liczymy) nie zostaje nad innym ekranem po przejściu z Pulpitu albo KPI (przegląd UI 2026-11-27).
  if (typeof MiaryTras !== 'undefined') MiaryTras.zamknij();
  if (STARE_EKRANY[nazwa]) [nazwa, parametry] = STARE_EKRANY[nazwa](parametry);
  const ekran = EKRANY[nazwa];
  if (!ekran) return;
  if (jestPodgladem() && !ekranyPodgladu().includes(nazwa)) return;     // podgląd: tylko Pulpit i Trasy (Prezes: + KPI, Sprzedaż)
  if (tylkoSprzedaz() && !EKRANY_SPRZEDAWCY.includes(nazwa)) return;   // handlowiec i przedstawiciel: tylko swoje ekrany
  if (ekran.tylkoSprzedaz && !maEkranSprzedazy()) return;
  if (ekran.widac && !ekran.widac()) return;                          // 18.12: ekran „KPI” (widziKpi)
  if (ekran.tylkoBiuro && !jestBiuro()) return;
  if (ekran.tylkoAdministrator && !jestAdministratorem()) return;
  if (!ekranDozwolony(nazwa)) return;                                 // 18.12: ekrany kierowcy i sprzedawcy tylko dla nich
  // Wyjście z Ustawień przez menu, pasek albo powiadomienie — to samo pytanie o niezapisane zmiany co między częściami.
  if (stan.uz && stan.ekran === 'ustawienia' && nazwa !== 'ustawienia' && typeof moznaOpuscicGrupe === 'function'
      && document.querySelector('#tresc .ustawienia-ekran')) {
    zamknijMenu();
    if (!await moznaOpuscicGrupe()) return;
  }
  stan.ekran = nazwa;
  // 16.12: Podgląd Spedycji w Sprzedaży i Zamówieniach pracuje na swoich danych — bez plakietki „Tylko podgląd” (dotyczy tras).
  document.body.classList.toggle('podglad-w-sprzedazy', jestPodglademSpedytora() && (nazwa === 'sprzedaz' || nazwa === 'zamowienia'));
  // Audyt 18.12: plakietka „Tylko podgląd” mówi o planie tras („To konto tylko ogląda plan tras”), a na telefonie 375 px ucinała tytuł
  // innych ekranów („Ustawi…”, „Statyst…”). Na telefonie zostaje na Pulpicie i Trasach (style.css, @media), na komputerze wszędzie jak dotąd.
  document.body.classList.toggle('podglad-poza-planem', !['pulpit', 'trasy', 'trasa'].includes(nazwa));
  stan.parametryEkranu = parametry || {};
  zapamietajEkran(nazwa, stan.parametryEkranu);
  document.getElementById('tytul-ekranu').textContent = tytulEkranu(ekran);
  document.querySelectorAll('.menu button[data-ekran], .pasek-dolny button[data-ekran]')
    .forEach(b => b.classList.toggle('wybrany', b.dataset.ekran === pozycjaMenuEkranu(nazwa)));
  zaznaczWiecej();
  zamknijMenu();
  const tresc = document.getElementById('tresc');
  Szkice.odepnij(tresc);                 // szkic poprzedniego ekranu (np. formularz trasy) nie słucha już nowego
  tresc.innerHTML = '<div class="pusto">Wczytuję…</div>';
  window.scrollTo(0, 0);
  const nr = ++numerRysowaniaEkranu;
  try {
    await ekran.rysuj(tresc, parametry || {});
    // Liczby Sprzedaży w menu: najwyżej raz na minutę (i od razu po zapisie — spOdswiez); ekran Mój dzień podaje je sam.
    if (typeof SprzedazUI !== 'undefined' && SprzedazUI.liczbyMenu) SprzedazUI.liczbyMenu();
  } catch (e) {
    // Błąd starszego rysowania nie zasłania ekranu, który już narysowało nowsze (szybkie przejścia, 11.12).
    if (nr !== numerRysowaniaEkranu) return;
    tresc.innerHTML = `<div class="karta"><h2>Nie udało się wczytać</h2>
      <p class="slaby">${escHtml(poLudzku(e))}</p>
      <button class="glowny" id="ekran-sprobuj">Spróbuj ponownie</button></div>`;
    // 21.12: bez atrybutu onclick — każdy taki atrybut to raport CSP (script-src-attr, csp-raport w dzienniku programu).
    const ponow = tresc.querySelector('#ekran-sprobuj');
    if (ponow) ponow.onclick = () => pokazEkran(nazwa, parametry);
  }
}

let numerRysowaniaEkranu = 0;

/* Przerysowanie tego, co stoi na widoku, z tymi samymi parametrami
   (np. po powrocie połączenia z programem — ta sama trasa, nie pulpit). */
function odswiezEkran() {
  if (stan.ekran) pokazEkran(stan.ekran, stan.parametryEkranu);
}

function otworzMenu() {
  document.getElementById('menu').classList.add('otwarte');
  document.getElementById('zaslona').classList.add('widoczna');
  sygnalPrzewijaniaMenu();
}

/* 22.12 (właściciel: „Więcej” Strefy wzorem dla obu aplikacji): na niskim telefonie (320 × 568) Kamery i Ustawienia stoją pod
   zgięciem — klasa .da-sie-przewinac daje wygaszenie nad stopką, dopóki pod spodem są jeszcze pozycje (style.css). */
function sygnalPrzewijaniaMenu() {
  const menu = document.getElementById('menu');
  if (!menu) return;
  if (!menu._sygnalPodpiety) {
    menu._sygnalPodpiety = true;
    menu.addEventListener('scroll', sygnalPrzewijaniaMenu, { passive: true });
    window.addEventListener('resize', sygnalPrzewijaniaMenu);
  }
  menu.classList.toggle('da-sie-przewinac', menu.scrollHeight - menu.scrollTop - menu.clientHeight > 2);
}

/* 22.12 (właściciel, jak GK Produkcja): po odświeżeniu strony wraca ostatnio otwarty ekran. Nowy klucz 'ostatni-ekran.<id osoby>'
   (Pamiec → 'gk-trasy.ostatni-ekran.<id>'; istniejących kluczy nie ruszamy). Zapamiętujemy tylko ekrany z pozycją w menu tej roli
   i trasę z numerem (sprawdzaną przy starcie — skasowanej nie otwieramy). Kierowca zaczyna zawsze od „Moja trasa”;
   „Wyloguj” zapis kasuje (po zalogowaniu — ekran startowy roli). */
function kluczOstatniegoEkranu() { return stan.uz && stan.uz.id != null ? 'ostatni-ekran.' + stan.uz.id : ''; }
function zapamietajEkran(nazwa, parametry) {
  const klucz = kluczOstatniegoEkranu();
  if (!klucz || ekranDomyslny() === 'moja') return;
  const p = parametry || {};
  let zapis = null;
  if (nazwa === 'trasa') { if (!p.nowa && Number.isInteger(p.id) && p.id > 0) zapis = { ekran: 'trasa', id: p.id }; }
  else if (document.querySelector('.menu button[data-ekran="' + nazwa + '"]')) zapis = { ekran: nazwa };
  if (zapis) Pamiec.zapisz(klucz, JSON.stringify(zapis));
}
async function przywrocOstatniEkran() {
  const klucz = kluczOstatniegoEkranu();
  if (!klucz || ekranDomyslny() === 'moja') return false;
  let z = null;
  try { z = JSON.parse(Pamiec.czytaj(klucz) || 'null'); } catch (e) { z = null; }
  if (!z || typeof z.ekran !== 'string' || !EKRANY[z.ekran] || z.ekran === ekranDomyslny()) return false;
  if (z.ekran === 'trasa') {
    if (!Number.isInteger(z.id) || !ekranDozwolony('trasa')) return false;
    // Trasy już nie ma (404) albo nie wolno jej oglądać — zapis znika; bez sieci zostaje na następny raz. W obu razach ekran startowy.
    try { await API.get('/api/trasy/' + z.id); } catch (e) { if (e && (e.kod === 404 || e.kod === 403)) Pamiec.usun(klucz); return false; }
    pokazEkran('trasa', { id: z.id });
    return true;
  }
  const b = document.querySelector('.menu button[data-ekran="' + z.ekran + '"]');
  if (!b || b.hidden || b.classList.contains('ukryty') || !ekranDozwolony(z.ekran)) return false;
  pokazEkran(z.ekran);
  return true;
}
function zamknijMenu() {
  document.getElementById('menu').classList.remove('otwarte');
  document.getElementById('zaslona').classList.remove('widoczna');
}
function menuOtwarte() {
  const m = document.getElementById('menu');
  return !!m && m.classList.contains('otwarte');
}

/* 22.12 (właściciel): „Więcej” na telefonie zamyka się jak w GK Produkcja (szuflada.js): ×, dotknięcie obok (#zaslona), przesunięcie
   palcem w lewo o ponad 60 px (wyraźnie bardziej w bok niż w pionie — przewijanie listy menu go nie uruchamia) i Esc (podepnij…). */
function podepnijZamykanieMenu() {
  const menu = document.getElementById('menu');
  const x = document.getElementById('btn-menu-zamknij');
  if (x) x.onclick = zamknijMenu;
  if (!menu || menu._gestPodpiety) return;
  menu._gestPodpiety = true;
  let start = null;
  menu.addEventListener('touchstart', ev => {
    const t = ev.touches && ev.touches[0];
    start = t && menuOtwarte() ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  menu.addEventListener('touchend', ev => {
    const t = ev.changedTouches && ev.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x, dy = t.clientY - start.y;
    start = null;
    if (dx < -60 && Math.abs(dx) > 1.5 * Math.abs(dy)) zamknijMenu();
  }, { passive: true });
}

/* ------------------------------------------------------ dane podstawowe */

/* Nasze miejsca pobieramy ŚWIEŻO za każdym razem, gdy ma się z nich wybierać.

   Lista jest krótka (kilka pozycji), więc to nic nie kosztuje — a trzymanie jej
   w pamięci raz na sesję kończyło się tym, że po skasowaniu albo połączeniu
   magazynów biuro dalej widziało w trasie stan sprzed zmiany. Kopia w pamięci
   służy już tylko na wypadek braku sieci.                                     */
async function odswiezLokalizacje() {
  // Podgląd nie ma dostępu do miejsc wyjazdu (serwer: 403) — bez zapytania, bez błędu w konsoli (przegląd UI 2026-11-27).
  if (jestPodgladem() && !jestPodglademSpedytora()) return (stan.lokalizacje = stan.lokalizacje || []);
  try {
    stan.lokalizacje = await API.get('/api/lokalizacje');
  } catch (e) {
    stan.lokalizacje = stan.lokalizacje || [];      // bez sieci zostaje kopia
  }
  return stan.lokalizacje;
}

async function wczytajSlowniki() {
  try {
    // Lokalizacje sa tu razem z klientami, bo okno dodawania punktow do trasy
    // musi je miec ZAWSZE — takze po odswiezeniu strony wprost na ekranie trasy,
    // z pominieciem pulpitu. Kierowca ich nie pobierze (endpoint jest dla biura),
    // wiec brak uprawnien traktujemy jak pusta liste, a nie jak awarie.
    // Sprzedaż (15.12, B1): odmowa (403) jednego słownika to nie „brak połączenia” — pusta lista i dalej; handlowiec
    // i przedstawiciel nie pytają o auta Tras wcale (serwer ich nie daje tym rolom — §6.1).
    const sprzedawca = tylkoSprzedaz();
    const bezOdmowy = (zapytanie, zapas) => zapytanie.catch(e => { if (e && e.kod === 403) return zapas; throw e; });
    const [klienci, pojazdy, ustawienia, lokalizacje] = await Promise.all([
      bezOdmowy(API.get('/api/klienci'), []),
      sprzedawca ? Promise.resolve([]) : bezOdmowy(API.get('/api/pojazdy'), []),
      bezOdmowy(API.get('/api/ustawienia'), {}),
      // Kierowca i podgląd nie pytają wcale (403 w konsoli przy każdym wejściu było tylko szumem).
      kontoBiura() ? API.get('/api/lokalizacje').catch(() => []) : Promise.resolve([]),
    ]);
    stan.klienci = klienci; stan.pojazdy = pojazdy; stan.ustawienia = ustawienia;
    stan.lokalizacje = lokalizacje;
    await Kolejka.zapamietaj('slowniki', { klienci, pojazdy, ustawienia, lokalizacje });
  } catch (e) {
    const kopia = await Kolejka.przypomnij('slowniki');
    if (kopia) {
      stan.klienci = kopia.klienci; stan.pojazdy = kopia.pojazdy; stan.ustawienia = kopia.ustawienia;
      stan.lokalizacje = kopia.lokalizacje || [];
      komunikat('Brak połączenia — pracuję na danych z ostatniej synchronizacji');
    } else {
      stan.klienci = []; stan.pojazdy = []; stan.ustawienia = {}; stan.lokalizacje = [];
      komunikat('Brak połączenia i brak kopii danych na tym urządzeniu', 'blad');
    }
  }
}

function powodyNieudanych() {
  return (stan.ustawienia.powody_nieudanych || '')
    .split('\n').map(s => s.trim()).filter(Boolean);
}

/* Przegladarki wpuszczaja tryb offline (service worker) tylko na localhost
   albo po HTTPS. Pod zwyklym http://192.168… jest wylaczony i nie da sie tego
   obejsc — wiec zamiast po cichu nie dzialac, mowimy o tym wprost.          */
function trybOffline() {
  if (!('serviceWorker' in navigator)) {
    return {
      pelny: false,
      opis: 'ograniczony',
      wyjasnienie: 'Aplikacja trzyma potwierdzenia bez zasięgu i wysyła je po powrocie, ' +
        'ale musi być otwarta od wyjazdu. Otwórz ją jeszcze na firmowym wifi. ' +
        'Pełną pracę bez zasięgu włącza dopiero adres z https:// — patrz instrukcja.',
    };
  }
  return {
    pelny: true,
    opis: 'pełny',
    // „urządzenia”, nie „telefonu” — to samo okno widzi biuro na komputerze.
    wyjasnienie: 'Aplikacja otwiera się i działa bez zasięgu, także po ponownym ' +
      'uruchomieniu urządzenia.',
  };
}

/* ---------------------------------------------------------------- konto */

/* Trzy stemple wersji w jednym miejscu: pliki na dysku serwera, skrypt
   wczytany do przeglądarki i arkusz wczytany do przeglądarki. Gdy się różnią,
   przeglądarka chodzi na starej kopii — i to widać od razu, bez zgadywania.
   Do tego kilka żywych liczb o warstwach okna, bo mapa nad oknem wracała
   czterokrotnie i za każdym razem brakowało właśnie tych danych.           */
/* Wersja dla ludzi bez starego przedrostka („wersja 1c7d263b2ed1”, nie trasex-…). */
function wersjaDlaLudzi(w) {
  return String(w || '?').replace(/^(trasex|gk-trasy)-/, '');
}
/* 22.12 (właściciel): data wydania serwera dla ludzi — „2026.12.22-1018” → „22.12.2026” (tak samo GK Produkcja, aktualizacja.js →
   dataWydania). Inny tekst (stary serwer bez pola, piaskownica) → '' i zostaje dawny stempel. */
function dataWydania(w) {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})-\d{4}$/.exec(String(w || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

/* Stopka okna konta: sama wersja. Ramka z trzema stemplami i warstwami okna
   (stempelWersji) jest diagnostyką — widzi ją tylko administrator; reszta
   dostaje ją wyłącznie wtedy, gdy przeglądarka ma starą kopię (z przyciskiem). */
function stopkaWersji() {
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : stan.uz.wersja;
  // Pełna wersja techniczna w podpowiedzi (title) — dla serwisu, jak w hali (aktualizacja.js → wpiszWersje).
  return `<p class="konto-drobne wersja-stopka" title="${escHtml(`program ${stan.uz.wersja || '?'} · aplikacja ${skrypt}`)}">wersja ${escHtml(wersjaDlaLudzi(skrypt))}</p>`;
}

function stempelWersji() {
  const dysk = stan.uz.wersja || '?';
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : '?';
  const arkusz = (getComputedStyle(document.documentElement)
    .getPropertyValue('--wersja-arkusza') || '?').replace(/['"\s]/g, '') || '?';
  // Na GitHub Pages wygląd i program w biurze to dwie niezależne kopie —
  // o spójności przeglądarki mówią wtedy tylko skrypt i arkusz z jednej paczki.
  const osobneAdresy = !!API_BAZA;
  const zgodne = osobneAdresy ? skrypt === arkusz : (dysk === skrypt && dysk === arkusz);
  const pagesStarsze = osobneAdresy && zgodne && dysk !== '?' && dysk !== skrypt;
  if (!jestAdministratorem()) {
    return zgodne ? '' : `
    <div class="wstega blad" id="stempel-wersji" style="margin-top:10px">
      <b>Przeglądarka ma starą kopię programu</b>
      <button class="maly" id="btn-odswiez-program" style="margin-top:8px">Odśwież program</button>
    </div>`;
  }
  // Wszystko zgodne: administrator dostaje stemple zwinięte pod „wersja X”, a nie
  // niebieską ramkę w środku okna konta (STYL-GK §3: na dole samo „wersja X”).
  if (zgodne && !pagesStarsze) {
    return `<details class="konto-wersja" id="stempel-wersji"><summary>Szczegóły wersji</summary>
      ${osobneAdresy ? 'program w biurze' : 'pliki na dysku'}: <code>${escHtml(dysk)}</code><br>
      skrypt w przeglądarce: <code>${escHtml(skrypt)}</code><br>
      arkusz w przeglądarce: <code>${escHtml(arkusz)}</code><br>
      ${osobneAdresy ? `aplikacja z GitHub Pages, dane: <code>${escHtml(API_BAZA)}</code><br>` : ''}
      warstwa okna: <code id="stempel-warstwa">…</code></details>`;
  }
  return `
    <div class="wstega ${zgodne ? 'info' : 'blad'}" id="stempel-wersji" style="margin-top:10px">
      <b>${zgodne ? 'Program aktualny' : 'Przeglądarka ma starą kopię programu'}</b>
      <div class="male" style="margin-top:6px; font-weight:400">
        ${osobneAdresy ? 'program w biurze' : 'pliki na dysku'}: <code>${escHtml(dysk)}</code><br>
        skrypt w przeglądarce: <code>${escHtml(skrypt)}</code><br>
        arkusz w przeglądarce: <code>${escHtml(arkusz)}</code><br>
        ${osobneAdresy ? `aplikacja z GitHub Pages, dane: <code>${escHtml(API_BAZA)}</code><br>` : ''}
        warstwa okna: <code id="stempel-warstwa">…</code>
      </div>
      ${pagesStarsze ? `<div class="male" style="margin-top:6px">Na GitHub Pages jest inna wersja
        aplikacji niż program w biurze. Nową wersję wysyła sam program GK Produkcja — stan:
        Ustawienia → Serwer → Dostęp z telefonów → Stały adres (GitHub Pages).</div>` : ''}
      ${zgodne ? '' : `<button class="maly" id="btn-odswiez-program" style="margin-top:8px">
        Odśwież program</button>`}
    </div>`;
}

/* Czyści pamięć podręczną aplikacji i wczytuje ją od nowa. Dane firmy są na
   serwerze, a niewysłane zapisy w IndexedDB — tego NIE ruszamy. */
/* Trzy stemple muszą być zgodne: pliki na dysku, skrypt i arkusz w przeglądarce.
   Gdy nie są, przeglądarka chodzi na MIESZANCE wersji — a to potrafi się zdarzyć
   przy jednym mrugnięciu sieci, bo service worker podaje wtedy pojedynczy plik
   z kopii. Taka mieszanka niczego nie zgłasza: stary i nowy plik parsują się
   tak samo poprawnie, aplikacja po prostu zachowuje się nie tak, jak w kodzie.
   Dlatego program naprawia to sam, raz na sesję — bez proszenia o cokolwiek. */
async function sprawdzSpojnoscWersji() {
  const dysk = (stan.uz && stan.uz.wersja) || '';
  if (!dysk || dysk === '?') return;
  const skrypt = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : '';
  const arkusz = (getComputedStyle(document.documentElement)
    .getPropertyValue('--wersja-arkusza') || '').replace(/['"\s]/g, '');

  // API_BAZA niepuste: wygląd z GitHub Pages, dane z programu w biurze — dwie
  // NIEZALEŻNE kopie. Rozjazd z programem znaczy wtedy „biuro nie wysłało nowej
  // wersji”, a nie „przeglądarka ma mieszankę”. Kasowanie pamięci niczego by
  // nie naprawiło, a przeładowanie w kółko zostawiłoby kierowcę bez aplikacji.
  // Mieszankę poznaje się wtedy po dwóch plikach z TEJ SAMEJ paczki.
  const osobneAdresy = !!API_BAZA;
  const mieszanka = (skrypt !== arkusz) || (!osobneAdresy && dysk !== skrypt);
  if (!mieszanka) {
    // O nieopublikowanej wersji mówimy temu, kto może to naprawić — kierowca
    // nie ma dostępu do Ustawień i dostałby ostrzeżenie bez wyjścia.
    if (osobneAdresy && dysk !== skrypt && zarzadzaSerwerem()) {     // 21.12: grupa Serwer — tylko Menedżer i tutejszy admin
      komunikat('Na GitHub Pages jest inna wersja aplikacji niż program w biurze. '
        + 'Nową wersję wysyła sam program GK Produkcja — stan: Ustawienia → Serwer → Dostęp z telefonów '
        + '→ Stały adres (GitHub Pages).', 'blad');
    }
    return;
  }
  // Bez zasięgu kasowanie pamięci podręcznej jest nie do odrobienia: po
  // przeładowaniu nie ma skąd wziąć plików i kierowca zostaje ze stroną błędu.
  if (!navigator.onLine) {
    komunikat('Program chodzi na mieszance wersji. Naprawię to przy najbliższym '
      + 'zasięgu — na razie pracuj dalej.', 'blad');
    return;
  }

  // sessionStorage też jest wspólny dla całego źródła Pages — stąd przedrostek.
  const klucz = Pamiec.PRZEDROSTEK + 'naprawa-wersji';
  const proba = osobneAdresy ? skrypt + '|' + arkusz : dysk;
  let juzProbowano = false;
  try { juzProbowano = sessionStorage.getItem(klucz) === proba; } catch (e) { /* tryb prywatny */ }
  if (juzProbowano) {
    // Druga próba nic nie da — mówimy wprost zamiast kręcić się w kółko.
    komunikat('Przeglądarka chodzi na mieszance wersji programu. '
      + 'Dotknij kropki połączenia u góry („Dane w tym urządzeniu”) i pokaż tę ramkę serwisantowi.', 'blad');
    return;
  }
  try { sessionStorage.setItem(klucz, proba); } catch (e) { /* trudno */ }
  komunikat('Porządkuję pliki programu — chwila…', 'ok');
  await odswiezProgram();
}

/* Kasuje TYLKO własny service worker i własne pamięci podręczne (trasex-…).
   Na wspólnym źródle GitHub Pages leżą obok nich te z GK Flota i aplikacji
   hali — skasowanie wszystkiego zabrałoby kierowcy offline w innym programie. */
async function odswiezProgram() {
  try {
    if ('serviceWorker' in navigator) {
      // getRegistration() bez adresu = worker TEJ strony. Lista wszystkich
      // rejestracji oddałaby workery wszystkich aplikacji GK na wspólnym źródle Pages.
      const nasz = await navigator.serviceWorker.getRegistration();
      if (nasz) await nasz.unregister();
    }
    if (window.caches) {
      const klucze = await caches.keys();
      await Promise.all(klucze.filter(k => k.indexOf('trasex-') === 0).map(k => caches.delete(k)));
    }
  } catch (e) { /* i tak przeladujemy */ }
  location.reload();
}

/* „Dane w tym urządzeniu” (okno z Ustawienia → Moje konto i z kropki połączenia): licznik i „Wyślij teraz” tylko wtedy,
   gdy coś czeka (STYL-GK §3, jak w hali — przy zerze sam przycisk tylko mylił).
   Po wysyłce z tego przycisku licznik odświeża się w otwartym oknie. */
function pokazKolejkeWKoncie(pole) {
  const ile = pole.querySelector('#ile-w-kolejce');
  const wyslij = pole.querySelector('#btn-wyslij-teraz');
  if (!ile || !wyslij) return;
  // Zapisy biura czekające w tym komputerze (zapisBiura) też są „do wysłania” — dawniej licznik i „Wyślij teraz” ich
  // nie widziały (audyt 2026-11-30, T7).
  const razem = stan.wKolejce + (zapisyBiura.ile || 0);
  ile.textContent = razem;
  wyslij.parentNode.classList.toggle('ukryty', !(razem > 0));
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
  // srcdoc dziedziczy origin aplikacji (token sesji w localStorage). Arkusz to sam HTML do druku — skryptów w nim nie ma,
  // więc je wyłączamy (bez allow-scripts); allow-same-origin zostaje, żeby rodzic mógł wywołać print(), allow-modals — okno druku.
  ramka.setAttribute('sandbox', 'allow-modals allow-same-origin');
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
    tytul: 'Kody QR aplikacji', ikona: 'telefon',
    konto: true,
    tresc: `<p class="konto-drobne">Zeskanuj kod aparatem telefonu, otwórz stronę i dodaj ją do ekranu
        głównego. GK Produkcja, GK Strefa Płyt i GK Flota — konto GK (imię i nazwisko oraz hasło);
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
                 : `<div class="kod-aplikacji-qr brak">${a.komputer ? ikonka('komputer') : '—'}</div>`}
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
   Jedno miejsce dla paska, kropki, dymków i pytań (2026-10-16). */
function slowoUrzadzenia(przypadek, komputer) {
  const k = komputer === undefined ? naKomputerze() : komputer;
  if (przypadek === 'dopelniacz') return k ? 'tego urządzenia' : 'telefonu';
  if (przypadek === 'miejscownik') return k ? 'tym urządzeniu' : 'tym telefonie';
  return k ? 'urządzeniu' : 'telefonie';
}

/* Podpowiedź kropki w nagłówku — te same słowa i odmiana co pasek (R5, R6 2026-10-16;
   dawniej „2 zapisy czeka” i „telefon” na komputerze). */
function tytulKropkiSieci({ online, wKolejce, odrzucone, bezPamieci, komputer, serwer }) {
  const n = wKolejce || 0;
  if (bezPamieci) return `Pamięć ${slowoUrzadzenia('dopelniacz', komputer)} nie odpowiada — dotknij kropki`;
  if (odrzucone) {
    return `${odrzucone} ${odmiana(odrzucone, 'zapis nie przeszedł', 'zapisy nie przeszły',
      'zapisów nie przeszło')} — dotknij kropki`;
  }
  if (!online) {
    return n ? `Brak sieci — ${n} ${odmiana(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie`
      : `Brak sieci — zapisy zostają w ${slowoUrzadzenia('', komputer)}`;
  }
  if (serwer === false) {          // 20.12: te same słowa co pasek „Brak połączenia z serwerem”
    return `Brak połączenia z serwerem — ${n ? `${n} ${odmiana(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie`
      : `zapisy zostają w ${slowoUrzadzenia('', komputer)}`}`;
  }
  return n ? `${n} ${odmiana(n, 'zapis', 'zapisy', 'zapisów')} w wysyłce` : 'Połączono';
}

function tekstPaskaPolaczenia({ online, wKolejce, odrzucone, komputer, serwer, bezPolaczenia, zdjecia }) {
  const n = wKolejce || 0;
  const z = zdjecia || 0;
  // Zdjęcia z rampy to jedyne dane nie do odtworzenia — kierowca ma widzieć, że czekają (etap 3).
  const wTym = z ? ` (w tym ${z} ${odmiana(z, 'zdjęcie', 'zdjęcia', 'zdjęć')})` : '';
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
/* Nocny test 20.12: kropka w nagłówku świeciła na zielono pod wstęgą „Brak połączenia z serwerem” — patrzyła tylko na sieć.
   Teraz jedna funkcja klasy dla kropki (brak serwera = jak brak sieci) i odświeżanie razem z paskiem (oznaczSerwer woła tylko
   pasek). Czysta funkcja. */
function klasaKropkiSieci({ online, wKolejce, odrzucone, bezPamieci, serwer }) {
  return 'stan-sieci' + ((odrzucone || bezPamieci) ? ' odrzucone'
    : (!online || serwer === false ? ' offline' : (wKolejce ? ' czeka' : '')));
}
function odswiezKropkeSieci() {
  const kropka = document.getElementById('stan-sieci');
  if (!kropka) return;
  const s = { online: stan.online, wKolejce: stan.wKolejce, odrzucone: stan.odrzucone, bezPamieci: stan.bezPamieci,
    serwer: !stan.bezSerwera, komputer: naKomputerze() };
  kropka.className = klasaKropkiSieci(s);
  kropka.title = tytulKropkiSieci(s);
}
function odswiezPasekPolaczenia() {
  if (typeof odswiezKropkeSieci === 'function') odswiezKropkeSieci();   // wycinki app.js w testach mają sam pasek
  const el = document.getElementById('pasek-polaczenia');
  if (!el) return;
  const p = tekstPaskaPolaczenia({ online: stan.online, wKolejce: stan.wKolejce,
    odrzucone: stan.odrzucone, komputer: naKomputerze(), serwer: !stan.bezSerwera, bezPolaczenia: !!stan.trybOffline,
    zdjecia: stan.zdjecWKolejce });
  el.className = 'pasek-polaczenia ' + p.klasa;
  // Wybór właściciela 7.12 (T-54): „Brak sieci” i „Tryb bez połączenia” (klasa offline) mają przed tekstem znak ostrzeżenia,
  // a w style.css tło ostrzeżenia — wcześniej pasek zlewał się z nagłówkiem. Tekst i pozostałe stany paska bez zmian.
  if (p.klasa === 'offline' && p.tekst) el.innerHTML = ikonka('ostrzezenie', 20) + escHtml(p.tekst);
  else el.textContent = p.tekst;
  // 10.12.2026: zwykłą kolejkę („Wysyłanie: N”) pokazuje żółty pasek „czeka na wysłanie” z przyciskiem „Wyślij” — dwa paski
  // o tym samym byłyby szumem. Brak sieci, brak serwera i odrzucone zostają na tym pasku jak dotąd.
  const zoltyPasek = !!document.getElementById('pasek-czeka') && !!stan.uz;
  el.hidden = !p.tekst || (p.klasa === 'kolejka' && zoltyPasek);
}

function otworzInstrukcje() {
  window.open(`instrukcja.html?v=${typeof WERSJA_SKRYPTU === 'string' ? WERSJA_SKRYPTU : ''}`, '_blank', 'noopener');
}

/* Wygląd (właściciel 12.12.2026: „przenieśmy personalizację do ustawień”): przycisku „Personalizacja” w nagłówku i okna już
   nie ma — Tryb (Jak w systemie / Jasny / Ciemny / Wysoki kontrast) i Wielkość tekstu są częścią „Wygląd” karty
   Ustawienia → Moje konto (rysujMojeKonto → wyborPersonalizacji). Każda rola, telefon i komputer; zapis na koncie. */

/* Ustawienia → Moje konto — karta jak w hali (STYL-GK §3): kto (imię, rola, program) → pozycje pełnej szerokości, ikona
   i napis do lewej: Dane w tym urządzeniu (plakietka „czeka N”; okno z „Zapisami bez połączenia”, odrzuconymi i wersją),
   (Kody QR aplikacji od 21.12 na górze menu), Moje uprawnienia (każda rola oprócz Szefa Sprzedaży, Menedżera i Prezesa — od 18.12 także kierowca,
   Podgląd i sprzedaż: swoja rola i jej opis; Szef, Menedżer i Prezes mają „Role i uprawnienia” w grupie Ludzie) → „Wygląd” (tryb i wielkość tekstu) → na dole [Zmień hasło] [Wyloguj] obok siebie (≤ 340 px jeden pod drugim).
   Formularz hasła rozwija się pod tym rzędem; chowa się wtedy sam „Zmień hasło”. */
function rysujMojeKonto(el) {
  // Zapisów czekających Moje konto nie powtarza — pokazuje je żółty pasek (STYL-GK §3, jak GK Flota).
  // aria-label: ikona „wyloguj” zostaje przy napisie (STYL-GK §3 pkt 3; reguła §1d.7 w style.css chowa ikony zwykłych przycisków).
  const wyloguj = `<button type="button" id="mk-wyloguj" aria-label="Wyloguj">${ikonka('wyloguj')}Wyloguj</button>`;
  el.innerHTML = `<div class="karta moje-konto">
      <p class="konto-kto"><b>${escHtml(stan.uz.imie)}</b><span>${escHtml(etykietaRoli(stan.uz))}</span><span
        class="konto-program">GK Strefa Płyt</span></p>
      <div class="moje-konto-pozycje" id="mk-przyciski">
        <button type="button" id="mk-dane">${ikonka('dane')}Dane w tym urządzeniu</button>
        ${!jestAdministratorem() && !jestPrezesem() ? `<button type="button" id="mk-role">${ikonka('zamek')}Moje uprawnienia</button>` : ''}
      </div>
      ${!maKodyQR() && jestAdministratorem() ? `<p class="male slaby">Kody QR aplikacji są dla kont z GK Produkcja.
        Zalogowano kontem awaryjnym tego programu — zaloguj się swoim kontem z GK Produkcja (imię i nazwisko), żeby je zobaczyć.</p>` : ''}
      ${wyborPersonalizacji()}
      ${trescZmianySekretu('Zmień hasło', wyloguj)}
    </div>`;
  podepnijZmianeSekretu(el);
  podepnijPersonalizacje(el);
  el.querySelector('#mk-dane').onclick = oknoDanychUrzadzenia;
  const role = el.querySelector('#mk-role');
  if (role) role.onclick = () => otworzRole(null).catch(e => komunikat(poLudzku(e), 'blad'));
  el.querySelector('#mk-wyloguj').onclick = () => wyloguj();
}

/* Część „Wygląd” karty Moje konto: Tryb (Jak w systemie / Jasny / Ciemny / Wysoki kontrast) i Wielkość tekstu — ten sam wzór
   co w Panelu Zarządczym GK i GK Flota (lista w gk-motywy.js, wygląd w gk-motywy.css). Motywów firmowych nie ma (12.12.2026).
   Wybór zapisuje się od razu (Personalizacja.ustaw), część przerysowuje się sama. */
function wyborPersonalizacji() {
  const o = Personalizacja.obecne();
  /* „Mniejszy” tylko na komputerze (≥ 821 px, jak w hali 11.12): na telefonie gk-motywy.css go nie stosuje (pismo, pola
     i dotyk zeszłyby poniżej standardu), więc tu go nie ma, a zapis „mniejszy” z komputera widać jako „Zwykły”. */
  let naTelefonie = false;
  try { naTelefonie = !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches); } catch (e) { /* bez matchMedia — komputer */ }
  const pigulki = (pole, lista, wybrany) => lista.map(([kod, nazwa]) => `<button type="button" data-personalizacja="${pole}"
    data-wartosc="${escHtml(kod)}" aria-pressed="${wybrany === kod}">${escHtml(nazwa)}</button>`).join('');
  return `<section class="wybor-personalizacji gk-wyglad" aria-labelledby="wyglad-tytul">
    <h3 id="wyglad-tytul">Wygląd</h3>
    <p class="konto-podtytul" id="wyglad-tryb">Tryb</p>
    <div class="wybor-wygladu" role="group" aria-labelledby="wyglad-tryb">${pigulki('tryb', MOTYWY_GK.TRYBY, o.tryb)}</div>
    <p class="konto-podtytul" id="wyglad-tekst">Wielkość tekstu</p>
    <div class="wybor-wygladu" role="group" aria-labelledby="wyglad-tekst">${naTelefonie
      ? pigulki('tekst', MOTYWY_GK.TEKSTY.filter(([k]) => k !== 'mniejszy'), o.tekst === 'mniejszy' ? 'zwykly' : o.tekst)
      : pigulki('tekst', MOTYWY_GK.TEKSTY, o.tekst)}</div>
    <p class="konto-drobne">Zapisane na Twoim koncie — to samo na każdym urządzeniu.</p></section>`;
}

/* Długi tytuł ekranu (np. „Terminowość planowania”, „Kalisz — Ostrów”) dostaje klasę .dlugi — na telefonie 14 px, na 320 px
   13 px (style.css), żeby mieścił się w całości bez wielokropka. Ta sama reguła co dopasujTytul w GK Flota. */
function dopasujTytul() {
  const t = document.getElementById('tytul-ekranu');
  if (!t) return;
  // 22.12: „Nowa trasa · 22.12.2026” w jednym wierszu (wielokropek, gdy brak miejsca) — data z rokiem zostaje cała w kodzie strony.
  const ustaw = () => {
    t.classList.toggle('dlugi', t.textContent.trim().length > 16);
    t.classList.toggle('jedna-linia', /^Nowa trasa · /.test(t.textContent.trim()));
  };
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

/* Okno pod dzwonkiem (decyzja właściciela 10.12.2026): u góry lista powiadomień tej osoby (program w biurze, 14 dni;
   bez sieci — ostatnia kopia z urządzenia), na dole ustawienia: powiadomienia także przy zamkniętej aplikacji
   (rysujPowiadomienia) i dźwięki (poleDzwieku — przełącznik i „Sprawdź dźwięki”). Dotknięcie powiadomienia otwiera
   jego ekran (ten sam adres co z pushu). Otwarcie okna gasi kropkę „nowe” na dzwonku. */
function oknoPowiadomien() {
  // 22.12 (spójność z GK Produkcja, konto.js → oknoPowiadomien; STYL-GK §1d.3): zwykłe okno — na telefonie od dołu, × w tytule,
  // jeden „Zamknij” na całą szerokość; w ustawieniach nagłówki „Powiadomienia” i „Dźwięki”. Logika i klucze bez zmian.
  okno({
    tytul: 'Powiadomienia',
    klasa: 'okno-powiadomien',
    tresc: `
      <div class="lista-powiadomien" id="lista-powiadomien"><p class="konto-drobne">Wczytuję…</p></div>
      <fieldset class="ustawienia-powiadomien"><legend>Ustawienia</legend>
        <div class="ustawienie-powiadomien"><b>Powiadomienia</b>
          <p class="konto-drobne">${jestBiuro()
            ? 'Nieudana dostawa i raport z usterkami — od razu, także przy zamkniętej aplikacji.'
            : 'Nowa albo zmieniona trasa na dziś i jutro oraz uwagi od biura — także przy zamkniętej aplikacji.'}</p>
          <div id="push-konto" class="konto-push"><p class="konto-drobne">Sprawdzam…</p></div>
        </div>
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

/* 22.12: lista przewija się w swojej ramce (najwyżej 42 % ekranu, 340 px — jak GK Produkcja), ale ramka kończy się na granicy
   wpisu — ostatni widoczny wpis nie jest ucięty w połowie (zrzuty 22.12). Dalsze wpisy widać po przewinięciu. */
function dopasujWysokoscListyPowiadomien(el) {
  if (!el || !el.isConnected) return;
  el.style.maxHeight = '';
  const limit = Math.min((window.innerHeight || 800) * 0.42, 340);
  const wpisy = [...el.querySelectorAll('ul.powiadomienia > li')];
  if (wpisy.length < 2 || el.scrollHeight <= limit) return;
  const gora = el.getBoundingClientRect().top - el.scrollTop;
  let dol = 0;
  for (const li of wpisy) {
    const d = li.getBoundingClientRect().bottom - gora;
    if (d > limit) break;
    dol = d;
  }
  if (dol > 0) el.style.maxHeight = Math.ceil(dol) + 'px';
}

const PAMIEC_POWIADOMIEN = 'powiadomienia-lista';   // Kolejka (IndexedDB) — kopia listy na drogę bez sieci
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
    + `<ul class="powiadomienia">${lista.map((p, i) => `<li><button type="button" class="powiadomienie${alarmPowiadomienia(p) ? ' pilne' : ''}" data-nr="${i}"${p.adres ? '' : ' disabled'}>
        ${ikonka(ikonaPowiadomienia(p))}<span class="powiadomienie-tresc"><b>${escHtml(p.tytul || 'Powiadomienie')}</b>
        ${p.tresc ? `<span>${escHtml(p.tresc)}</span>` : ''}<span class="powiadomienie-czas">${escHtml(czasNaEkran(p.czas))}</span></span></button></li>`).join('')}</ul>`;
  dopasujWysokoscListyPowiadomien(el);
  el.querySelectorAll('[data-nr]').forEach(b => b.onclick = () => {
    const p = lista[+b.dataset.nr];
    if (!p || !p.adres) return;
    zamknijOkno();
    otworzAdres(p.adres);
  });
}

/* Nocny test 20.12: „Nowa trasa Nr … na dziś” serwer wysyła jako pilne (dźwięk i push), a lista pod dzwonkiem rysowała ją
   czerwonym trójkątem alarmu z paskiem — jak odwołaną trasę. Nowa trasa to informacja: ikona `info` z gk-ikony.js, bez paska.
   Tytuł układa serwer (wiadomosci_o_trasie: „Nowa trasa Nr …”). Dźwięk i push bez zmian. Czyste funkcje. */
function powiadomienieInformacyjne(p) {
  return /^Nowa trasa\b/.test(String((p && p.tytul) || ''));
}
function alarmPowiadomienia(p) {
  return !!(p && p.pilne) && !powiadomienieInformacyjne(p);
}
function ikonaPowiadomienia(p) {
  return powiadomienieInformacyjne(p) ? 'info' : (alarmPowiadomienia(p) ? 'ostrzezenie' : 'alerty');
}

/* Kropka „nowe” na dzwonku: najwyższy numer powiadomienia, które ta osoba już widziała w oknie (Pamiec, nowy klucz
   „gk-trasy.powiadomienia-widziane.<id>”). Nowe zdarzenie w otwartej aplikacji (sprawdzZdarzenia) zapala ją od razu. */
function kluczWidzianych() { return 'powiadomienia-widziane.' + (stan.uz ? stan.uz.id : 0); }
function oznaczPowiadomieniaWidziane(lista) {
  const max = (lista || []).reduce((m, p) => Math.max(m, Number(p.id) || 0), 0);
  if (max > (Number(Pamiec.czytaj(kluczWidzianych())) || 0)) Pamiec.zapisz(kluczWidzianych(), String(max));
  pokazNoweNaDzwonku(false);
}
/* 22.12 (STYL-GK §3, jak GK Produkcja: hala.css → .naglowek .nag-liczba): liczba nowych w czerwonym kółku 18 px zamiast samej kropki.
   sa: liczba nowych; true = przyszło coś nowego, liczby jeszcze nie znamy (pokaż co najmniej o jedno więcej i dopytaj program);
   false/0 = nic. Klasa „ma-nowe” zostaje (to samo znaczenie co dawna kropka). */
let _nowychNaDzwonku = 0;
function pokazNoweNaDzwonku(sa) {
  const b = document.getElementById('btn-dzwonek');
  const n = sa === true ? _nowychNaDzwonku + 1 : Math.max(0, Number(sa) || 0);
  _nowychNaDzwonku = n;
  if (sa === true) setTimeout(() => { sprawdzNowePowiadomienia(true); }, 1500);   // dokładna liczba; nie mniej niż już widać
  if (!b) return;
  b.classList.toggle('ma-nowe', n > 0);
  const liczba = b.querySelector('.nag-liczba');
  if (liczba) { liczba.textContent = n > 9 ? '9+' : String(n); liczba.hidden = !n; }
}
async function sprawdzNowePowiadomienia(tylkoWiecej) {
  if (!stan.uz || !stan.token) return;
  try {
    const w = await API.get('/api/powiadomienia');
    const lista = (w && w.powiadomienia) || [];
    const widziane = Number(Pamiec.czytaj(kluczWidzianych())) || 0;
    const ile = lista.filter(p => (Number(p.id) || 0) > widziane).length;
    pokazNoweNaDzwonku(tylkoWiecej ? Math.max(ile, _nowychNaDzwonku) : ile);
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
        odrzucone: stan.odrzucone, bezPamieci: stan.bezPamieci, komputer: naKomputerze(), serwer: !stan.bezSerwera }))}</p>
      ${kontoBiura() ? `<p class="konto-drobne">Gdy program w biurze nie odpowiada (np. trwa aktualizacja serwera), zmiany i niezapisane
          formularze czekają w tym komputerze, a po powrocie połączenia wysyłają się same. Nowych tras, punktów, klientów, aut
          i importu z Excela to nie dotyczy — tych bez programu nie zapiszesz.</p>
        <div class="przyciski-konta">
          <button type="button" id="btn-zapis-bez-polaczenia" aria-pressed="${kolejkowanieBiuraWlaczone()}">${napisZapisuBezPolaczenia()}</button>
        </div>` : ''}
      <p class="konto-drobne">Czeka na wysłanie: <span id="ile-w-kolejce">…</span></p>
      <p class="konto-drobne ${stan.obceWKolejce ? '' : 'ukryty'}" id="obce-w-kolejce"></p>
      <p class="konto-drobne">${escHtml(trybOffline().wyjasnienie)}</p>
      <div class="ukryty"><button type="button" id="btn-wyslij-teraz">Wyślij teraz</button></div>
      ${stopkaWersji()}
      ${stempelWersji()}`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      const bezPolaczenia = pole.querySelector('#btn-zapis-bez-polaczenia');
      if (bezPolaczenia) bezPolaczenia.onclick = () => {
        // Wyłączenie wraca do komunikatu „nie zapisano” przy braku programu; zapisy już czekające i tak się wyślą.
        if (kolejkowanieBiuraWlaczone()) Pamiec.zapisz(USTAWIENIE_ZAPISU_BEZ_POLACZENIA, '0');
        else Pamiec.usun(USTAWIENIE_ZAPISU_BEZ_POLACZENIA);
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
      pole.querySelector('#btn-wyslij-teraz').onclick = async () => {
        await wyslijZapisyBiura();
        await synchronizuj(false);
        pokazKolejkeWKoncie(pole);
      };
      const odswiez = pole.querySelector('#btn-odswiez-program');
      if (odswiez) odswiez.onclick = odswiezProgram;
      // liczone teraz, gdy okno JUZ jest otwarte — wczesniej zawsze pokazywalo „brak"
      const warstwa = pole.querySelector('#stempel-warstwa');
      if (warstwa) {
        const st = getComputedStyle(document.getElementById('okno-tlo'));
        const mapa = document.querySelector('.leaflet-container');
        warstwa.textContent = `${st.position} / z-index ${st.zIndex}`
          + ` · body: ${document.body.classList.contains('okno-otwarte') ? 'okno-otwarte' : 'brak'}`
          + (mapa ? ` · mapa: ${getComputedStyle(mapa).visibility}` : ' · mapy brak na ekranie');
      }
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
  // 22.12 (właściciel): data wydania serwera („wersja 22.12.2026”), jak w GK Produkcja; bez niej (stary serwer, piaskownica) — stempel.
  // Pełny kod zostaje w podpowiedzi i w Ustawieniach → Moje konto (stopkaWersji) — do zgłaszania błędów.
  const data = dataWydania(stan.uz.wydanie);
  el.textContent = 'wersja ' + (data || wersjaDlaLudzi(skrypt));
  el.title = (data ? `wydanie ${stan.uz.wydanie} · ` : '') + `program ${stan.uz.wersja || '?'} · aplikacja ${skrypt}`;
}

function napisZapisuBezPolaczenia() {
  return kolejkowanieBiuraWlaczone() ? (ikonka('zapisz') + 'Zapisy bez połączenia: włączone') : (ikonka('zapisz') + 'Zapisy bez połączenia: wyłączone');
}

/* Dźwięk w Moim koncie → Powiadomienia (2026-10-16, ten sam układ w GK Flota):
   zdanie, przełącznik „Dźwięk powiadomień: włączony/wyłączony” (aria-pressed)
   i „Sprawdź dźwięki” — info → pilne → awaria, żeby człowiek usłyszał, czym
   różni się zwykła wiadomość od pilnej, zanim zadzwoni naprawdę. */
function poleDzwieku() {
  // Wybór właściciela 7.12 (T-56): dopóki przeglądarka czeka na pierwszy gest, pod stanem stoi jedno zdanie wyjaśnienia
  // (odswiezDopisekDzwieku). 22.12 (jak GK Produkcja, konto.js → rysujDzwiek): nagłówek „Dźwięki”, stan „Włączone…” /
  // „Wyłączone…”, przycisk „Wyłącz dźwięki” / „Włącz dźwięki” (ten sam przełącznik i klucz Pamiec 'dzwiek') i „Sprawdź dźwięki”.
  const dotyk = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return `<div class="ustawienie-powiadomien" id="ustawienie-dzwiekow"><b>Dźwięki</b>
      <p class="konto-drobne" id="dzwiek-stan">${stanDzwiekuTekst()}</p>
      <p class="konto-uwaga" id="dzwiek-czeka"${stan.uz && dzwiekCzekaNaGest() ? '' : ' hidden'}>${
        dotyk ? 'Dźwięk ruszy po pierwszym dotknięciu ekranu.' : 'Dźwięk ruszy po pierwszym kliknięciu.'}</p>
      <button type="button" id="btn-dzwiek" aria-pressed="${Dzwiek.wlaczony()}">${napisDzwieku()}</button>
      <button type="button" id="btn-sprawdz-dzwieki" aria-label="Sprawdź dźwięki">${ikonka('glos')}Sprawdź dźwięki</button>
    </div>`;
}
/* Stan dźwięku w oknie Powiadomienia (zielony „Włączone…” / zwykły „Wyłączone…”, jak .hala-push-ok / .hala-push-uwaga). */
function stanDzwiekuTekst() {
  return Dzwiek.wlaczony() ? '<span class="konto-ok">Włączone — nowa sprawa daje dźwięk w tym urządzeniu</span>'
    : '<span class="konto-uwaga">Wyłączone — nie usłyszysz nowych spraw w tym urządzeniu</span>';
}
function odswiezDopisekDzwieku() {
  const dopisek = document.getElementById('dzwiek-czeka');
  if (dopisek) dopisek.hidden = !(stan.uz && dzwiekCzekaNaGest());
}
/* D6 (decyzja właściciela 8.12, ten sam zapis w GK Flota): zdanie „Dźwięk ruszy po pierwszym dotknięciu” tylko wtedy, gdy dźwięk
   NAPRAWDĘ czeka na gest — strona nie dostała jeszcze żadnego dotknięcia ani kliknięcia (navigator.userActivation). Po pierwszym
   geście przeglądarka wpuszcza dźwięk sama (AudioContext.resume() kończy się chwilę później), a zdanie stało pod „Dźwięk
   powiadomień: włączony”, choć dźwięk już działał. Przeglądarka bez userActivation — jak dotąd (sam stan AudioContext). */
function dzwiekCzekaNaGest() {
  if (stanPaskaDzwieku() !== 'czeka') return false;
  const aktywacja = typeof navigator !== 'undefined' ? navigator.userActivation : null;
  return !(aktywacja && aktywacja.hasBeenActive);
}
function napisDzwieku() {
  // 22.12: napis przełącznika mówi, co zrobi kliknięcie (jak GK Produkcja); stan stoi nad nim (stanDzwiekuTekst).
  return Dzwiek.wlaczony() ? 'Wyłącz dźwięki' : 'Włącz dźwięki';
}
/* Pasek u góry (ocena UX D1, 2026-11-18): dźwięk powiadomień jest wyłączony przełącznikiem albo przeglądarka go jeszcze
   nie wpuściła (czeka na pierwsze dotknięcie) — ktoś, kto polega na dźwięku przy nieudanej dostawie, ma to widzieć od
   razu, a nie dopiero w „Moim koncie”. Znika, gdy dźwięk działa. Mechanika ta sama (Dzwiek, GKDzwieki). */
function stanPaskaDzwieku() {
  if (!Dzwiek.wlaczony()) return 'wylaczony';
  const g = window.GKDzwieki;
  if (g && typeof g.gotowy === 'function' && !g.gotowy()) return 'czeka';
  return '';
}

/* R-5 (decyzja właściciela 2026-12-07): paska „Dźwięk wyłączony” / „Dotknij, aby włączyć dźwięk” już nie ma — stan mówi dzwonek
   w nagłówku (#btn-dzwonek, biuro i kierowca): dzwoniący (`dzwonek-dzwoni`) = dźwięk działa; zwykły (`alerty`) = wyłączony w Moim
   koncie albo przeglądarka czeka na pierwsze dotknięcie (wtedy sam zmienia się na dzwoniący). Nazwy funkcji zostały (wołają je inne
   miejsca); ten sam klucz Pamiec 'dzwiek' co przełącznik w Moim koncie. */
function odswiezPasekDzwieku() {
  odswiezDopisekDzwieku();
  const b = document.getElementById('btn-dzwonek');
  if (!b) return;
  const powod = stanPaskaDzwieku();
  const stanD = powod ? 'cicho' : 'dzwoni';
  if (b.dataset.powod === powod && b.dataset.stan === stanD) return;
  // 10.12.2026: przycisk ma podpis „Powiadomienia” — zmienia się tylko ikona (.ik-dzwonka), nie cały przycisk.
  const ik = b.querySelector('.ik-dzwonka') || b;
  if (b.dataset.stan !== stanD) ik.innerHTML = ikonka(stanD === 'dzwoni' ? 'dzwonek-dzwoni' : 'alerty', 18);
  b.dataset.stan = stanD;
  b.dataset.powod = powod;
  const dotyk = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  // Dzwonek otwiera okno powiadomień (10.12.2026); podpowiedź mówi, co z dźwiękiem w tym urządzeniu.
  b.title = stanD === 'dzwoni' ? 'Powiadomienia — dźwięk włączony'
    : (powod === 'czeka' ? `Powiadomienia — dźwięk jeszcze nie działa (ruszy po pierwszym ${dotyk ? 'dotknięciu' : 'kliknięciu'})`
      : 'Powiadomienia — dźwięk wyłączony');
  b.setAttribute('aria-label', b.title);
  b.removeAttribute('aria-pressed');
}

let zegarPaskaDzwieku = 0;
function startPaskaDzwieku() {
  const b = document.getElementById('btn-dzwonek');
  if (b && !b.onclick) {
    // Decyzja właściciela 10.12.2026: dzwonek „Powiadomienia” otwiera okno — u góry lista, na dole ustawienia (powiadomienia,
    // przy zamkniętej aplikacji, dźwięki). Dawne przełączanie dźwięku jednym kliknięciem jest w tym oknie (#btn-dzwiek).
    // Samo kliknięcie i tak odblokowuje dźwięk w przeglądarce (gk-dzwieki.js), więc ikona zmienia się chwilę później.
    b.onclick = () => {
      if (!stan.uz) return;
      try { window.GKDzwieki && window.GKDzwieki.odblokuj(); } catch (e) { /* bez dźwięku w tej przeglądarce */ }
      oknoPowiadomien();
      setTimeout(odswiezPasekDzwieku, 200);
    };
    // Pierwsze dotknięcie gdziekolwiek odblokowuje dźwięk (gk-dzwieki.js) — dzwonek zmienia się od razu, nie po 2 s.
    for (const zd of ['pointerup', 'keyup']) document.addEventListener(zd, () => setTimeout(odswiezPasekDzwieku, 200), { passive: true });
  }
  odswiezPasekDzwieku();
  if (!zegarPaskaDzwieku) zegarPaskaDzwieku = setInterval(odswiezPasekDzwieku, 2000);
}

const PROBA_DZWIEKOW = [['info', 0], ['pilne', 1100], ['awaria', 3200], ['reakcja', 5400]];
function podepnijDzwiek(pole) {
  const przelacz = pole.querySelector('#btn-dzwiek');
  const sprawdz = pole.querySelector('#btn-sprawdz-dzwieki');
  if (przelacz) przelacz.onclick = () => {
    Dzwiek.ustaw(!Dzwiek.wlaczony());
    przelacz.innerHTML = napisDzwieku();
    przelacz.setAttribute('aria-pressed', String(Dzwiek.wlaczony()));
    const stanD = pole.querySelector('#dzwiek-stan');
    if (stanD) stanD.innerHTML = stanDzwiekuTekst();
    if (Dzwiek.wlaczony()) Dzwiek.zagraj('info');
    odswiezPasekDzwieku();                 // R-5: dzwonek w nagłówku (i zdanie pod przełącznikiem) od razu
  };
  if (sprawdz) sprawdz.onclick = () => {
    if (!Dzwiek.wlaczony()) { komunikat('Dźwięki są wyłączone — najpierw „Włącz dźwięki”', 'uwaga'); return; }
    PROBA_DZWIEKOW.forEach(([rodzaj, po]) => setTimeout(() => Dzwiek.zagraj(rodzaj), po));
  };
}

/* Zmiana sekretu w „Moim koncie” (STYL-GK §3). Od 2026-11-26 (właściciel: „całkowicie usunąć PIN z logowania”) jeden
   przycisk „Zmień hasło” dla KAŻDEGO konta — „Zmień PIN” zniknął. Formularz rozwija się dopiero po przycisku (jak
   w hali): obecne hasło, nowe ×2 → POST /api/zmien-haslo. Konto z Panelu (D43): nowe hasło idzie przez Panel, to
   urządzenie dostaje nowy znacznik, inne się wylogowują. Konto z jednym sekretem (tutejsze, Panel sprzed D43):
   serwer zmienia jego sekret (zmien_jedyny_sekret) — nowy to hasło min. 8 znaków (każde konto, także kierowca —
   jak GK Flota), dotychczasowy, krótszy działa do tej chwili. */

function trescZmianySekretu(zmien, obok) {
  // 22.12 (jak GK Produkcja i STYL-GK §3 pkt 3): na karcie sam rząd [Zmień hasło] [Wyloguj]; formularz otwiera się w oknie
  // (na telefonie od dołu, Anuluj | Zmień hasło) — formularzZmianySekretu. Pola, ich id i endpoint bez zmian.
  return `<div class="przyciski-konta moje-konto-dol" id="zmiany-sekretu">
        <button type="button" id="btn-pokaz-haslo">${zmien}</button>${obok || ''}
      </div>`;
}
function formularzZmianySekretu() {
  const opis = stan.uz.d43
    ? 'To hasło działa we wszystkich aplikacjach GK. Inne urządzenia poproszą o nowe hasło.'
    : (zPanelu() ? 'Konto z GK Produkcja — nowe hasło działa we wszystkich aplikacjach GK. '
                 : '') + 'Pozostałe urządzenia zostaną wylogowane.';
  return `<div id="zmiana-hasla" class="formularz-hasla">
        <p class="konto-drobne">${escHtml(stan.uz.imie)} · ${escHtml(opis)}</p>
        <label>Obecne hasło<input id="zh-stare" type="password" autocomplete="current-password" maxlength="128"></label>
        <label>Nowe hasło (min. 8 znaków)<input id="zh-nowe" type="password" autocomplete="new-password" maxlength="128"></label>
        <label>Powtórz nowe hasło<input id="zh-powtorz" type="password" autocomplete="new-password" maxlength="128"></label>
        <p class="blad-ustawienia" id="zh-blad" role="alert"></p>
      </div>`;
}

/* Nowy token (i znacznik) po zmianie sekretu — stare sesje przepadły, także ta. Weryfikator hasła bez sieci (D78):
   nowy, gdy program go dał (konto z Panelu, kierowca), inaczej stary rekord znika (stare hasło nie może otwierać
   aplikacji) — jak GK Flota. */
function przejmijPoZmianie(w) {
  if (w.token) { stan.token = w.token; Pamiec.zapisz('token', w.token); }
  if (w.znacznik) Znaczniki.zapamietaj([stan.uz.login, stan.uz.imie], w.znacznik, w.znacznik_do);
  if (gkOffline()) gkOffline().zapamietaj(Kolejka, stan.uz, stan.uz.rola === 'kierowca' ? w.offline : null,
                                          [stan.uz.login, stan.uz.imie]).catch(() => {});
}

function podepnijZmianeSekretu(pole) {
  const przycisk = pole.querySelector('#btn-pokaz-haslo');
  przycisk.onclick = () => oknoZmianySekretu(przycisk.textContent.trim() || 'Zmień hasło');
}

function oknoZmianySekretu(zmien) {
  const v = id => (document.querySelector('#okno-tresc ' + id) || {}).value || '';
  const zmienHaslo = async zamknij => {
    const blad = document.querySelector('#okno-tresc #zh-blad');
    const bledy = bledyHasla({ stare: v('#zh-stare'), nowe: v('#zh-nowe'), powtorz: v('#zh-powtorz'),
                               nazwa: stan.uz.imie, wymagajStarego: true });
    blad.textContent = bledy.join(' ');
    if (bledy.length) return;
    const w = await sprobuj(() => API.post('/api/zmien-haslo', { stare: v('#zh-stare').trim(), nowe: v('#zh-nowe').trim(),
                                                              offline: !!(gkOffline() && gkOffline().mozliwy()),
                                                              urzadzenie: navigator.userAgent.slice(0, 110) }),
      stan.uz.d43 ? 'Hasło zmienione — działa we wszystkich aplikacjach GK. Inne urządzenia poproszą o nowe hasło.'
                  : 'Hasło zmienione — pozostałe urządzenia zostały wylogowane');
    if (!w) return;
    // Zmiana hasła unieważnia stare sesje, więc trzeba przejąć nowy token,
    // inaczej wyrzuciłoby z aplikacji osobę, która właśnie ją zmieniła.
    przejmijPoZmianie(w);
    if (stan.uz.haslo_startowe) stan.uz.haslo_startowe = false;
    zamknij();                  // okno znika razem z polami (nic nie zostaje wpisane)
  };
  okno({
    tytul: zmien,
    tresc: formularzZmianySekretu(),
    przyciski: [{ napis: 'Anuluj', klik: z => z() },
                { napis: zmien, klasa: 'glowny', klik: zmienHaslo }],
    poOtwarciu: pole => {
      const pierwsze = pole.querySelector('#zh-stare');
      if (pierwsze) pierwsze.focus();
      // Enter w ostatnim polu = „Zmień hasło” (jak w formularzu na karcie przed 22.12).
      pole.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); zmienHaslo(zamknijOkno); }
      }));
    },
  });
}

/* Zapisy, ktorych serwer nie przyjal. Nie kasujemy ich za czlowieka —
   pokazujemy, co i dlaczego nie przeszlo, i zostawiamy decyzje jemu.        */
async function rysujOdrzucone(pole) {
  // Tylko zapisy zalogowanej osoby (T5): na wspólnym telefonie druga osoba nie może „Porzucić” cudzego podpisu
  // i zdjęć. Cudze odrzucone tylko liczymy — wrócą, gdy zaloguje się ich właściciel.
  const naUrzadzeniu = await Kolejka.listaOdrzuconych();
  const lista = stan.uz ? odrzuconeOsoby(naUrzadzeniu, stan.uz.id) : naUrzadzeniu;
  const obce = naUrzadzeniu.length - lista.length;
  // 14.12.2026 (F): bez liczników — cicha lista w części „Odrzucone zapisy” (dawniej w „Dane w tym urządzeniu”).
  const napisObcych = obce ? `<p class="male slaby">Na tym urządzeniu leżą też zapisy innej osoby — zobaczy je ona po
    zalogowaniu się tutaj. Nie kasuj danych aplikacji.</p>` : '';
  if (!lista.length) { pole.innerHTML = napisObcych; return; }

  const opis = (o) => {
    if (o.typ === 'dostawa') {
      const zalaczniki = (o.podpis ? 1 : 0) + ((o.zdjecia || []).length);
      return `Dostawa (punkt ${o.przystanek})`
        + (zalaczniki ? ` · ${zalaczniki} ${odmiana(zalaczniki, 'załącznik', 'załączniki', 'załączników')}` : '');
    }
    if (o.typ === 'raport') return `Raport pracy z ${dzienNaEkranie(o.data)}`;
    if (o.typ === 'pozycje') return 'Ślad GPS';
    if (o.typ === 'stan_trasy') return 'Rozpoczęcie/zakończenie trasy';
    if (o.typ === 'zaladunek') return `Załadunek (punkt ${o.przystanek})`;
    if (o.typ === 'zaladunek_pozniej') return `Załaduję później (punkt ${o.przystanek})`;
    if (o.typ === 'zdjecie_ladunku') return 'Zdjęcie ładunku';
    return o.typ;
  };

  pole.innerHTML = `
    <p class="male slaby">Nic nie zostało skasowane — leżą w tym urządzeniu. Gdy przyczyna zniknie, dotknij „Spróbuj ponownie”.</p>
    ${lista.length > 1 ? '<div class="przyciski" style="margin:0 0 8px"><button class="maly" id="ponow-wszystkie">Spróbuj ponownie wszystkie</button></div>' : ''}
    ${lista.map(o => `<div class="karta scisla" style="margin-bottom:8px">
        <div class="male"><b>${escHtml(opis(o))}</b></div>
        <div class="male slaby">${escHtml(o.blad)}</div>
        <div class="male slaby">zapisane ${escHtml(czasZIso(o.dodano))}</div>
        <div class="przyciski" style="margin-top:8px">
          <button class="maly" data-ponow="${escHtml(o.uuid)}">Spróbuj ponownie</button>
          <button class="maly" data-porzuc="${escHtml(o.uuid)}">Porzuć</button>
        </div>
      </div>`).join('')}${napisObcych}`;

  // Jedno dotknięcie dla wszystkich (np. 15 zapisów po braku załadunku): ponawia je po kolei, nic nie porzuca.
  const wszystkie = pole.querySelector('#ponow-wszystkie');
  if (wszystkie) wszystkie.onclick = async () => {
    for (const o of lista) await Kolejka.ponow(o.uuid);
    await odswiezStanSieci();
    await rysujOdrzucone(pole);
    synchronizuj(false);
  };
  pole.querySelectorAll('[data-ponow]').forEach(b => b.onclick = async () => {
    await Kolejka.ponow(b.dataset.ponow);
    await odswiezStanSieci();
    await rysujOdrzucone(pole);
    synchronizuj(false);
  });
  pole.querySelectorAll('[data-porzuc]').forEach(b => b.onclick = async () => {
    if (!await potwierdz('Porzucić ten zapis?',
      `Zniknie z ${slowoUrzadzenia('dopelniacz')} na dobre. Jeśli był w nim podpis albo zdjęcia — nie da się ich odzyskać.`)) return;
    await Kolejka.zapomnijOdrzucona(b.dataset.porzuc);
    await odswiezStanSieci();
    await rysujOdrzucone(pole);
  });
}

/* ----------------------------------------------------------------- start */

async function uruchom() {
  const formularz = document.getElementById('form-logowania');
  stan.poleLogowania = poleSekretu({ ident: document.getElementById('pole-loginu'),
                                     sekret: document.getElementById('pole-sekretu'),
                                     etykieta: document.getElementById('etykieta-sekretu') });
  formularz.onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const pole = document.getElementById('blad-logowania');
    pole.textContent = '';
    // 22.12 (jak GK Produkcja): formularz ma novalidate — puste pola mówi własny komunikat pod „Zaloguj” (STYL-GK §2), nie dymek przeglądarki.
    if (!String(f.get('login') || '').trim() || !String(f.get('pin') || '')) {
      pole.textContent = 'Wpisz imię i nazwisko oraz hasło.';
      (String(f.get('login') || '').trim() ? document.getElementById('pole-sekretu') : document.getElementById('pole-loginu')).focus();
      return;
    }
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
  // 10.12.2026: pasek połączenia, kropka i żółty pasek „czeka na wysłanie” otwierają „Dane w tym urządzeniu” (nie konto).
  document.getElementById('pasek-polaczenia').onclick = oknoDanychUrzadzenia;
  document.getElementById('pasek-czeka-tekst').onclick = oknoDanychUrzadzenia;
  document.getElementById('pasek-czeka-wyslij').onclick = wyslijZPaskaCzeka;
  document.getElementById('zaslona').onclick = zamknijMenu;
  podepnijZamykanieMenu();
  document.getElementById('okno-zamknij').onclick = zamknijZPytaniem;
  document.getElementById('okno-tlo').onclick = e => {
    if (e.target.id === 'okno-tlo') zamknijZPytaniem();
  };
  // Podpowiedź w atrybucie title jest na telefonie niewidzialna, a to właśnie
  // kierowca ma się dowiedzieć, że coś nie przeszło. Kropka musi być klikalna.
  document.getElementById('stan-sieci-btn').onclick = oknoDanychUrzadzenia;
  podepnijSzukajke();       // dowody.js: pole „Szukaj” w nagłówku (na telefonie rozwija je lupa)
  document.getElementById('btn-wyloguj').onclick = () => wyloguj();
  // Instrukcja (każda rola) — na dole menu, nad „Wyloguj”. Moje uprawnienia: Ustawienia → Moje konto. Kody QR aplikacji (21.12):
  // osobna pozycja Ustawień pod „Moje konto” (komputer i telefon), nie w menu bocznym.
  document.getElementById('btn-menu-instrukcja').onclick = () => { zamknijMenu(); otworzInstrukcje(); };
  document.querySelectorAll('.menu button[data-ekran]').forEach(b =>
    b.onclick = () => pokazEkran(b.dataset.ekran));
  // Esc: najpierw otwarte okno (to ono jest na wierzchu), inaczej otwarte „Więcej” (22.12, jak GK Produkcja).
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const tlo = document.getElementById('okno-tlo');
    if (menuOtwarte() && (!tlo || tlo.classList.contains('ukryty'))) { zamknijMenu(); return; }
    zamknijZPytaniem();
  });

  /* „Jak w telefonie” ma nadążyć, gdy telefon sam przełączy się o zmierzchu
     przy otwartej aplikacji. addListener to wersja dla starszych przeglądarek. */
  try {
    const czujnik = window.matchMedia('(prefers-color-scheme: dark)');
    if (czujnik.addEventListener) czujnik.addEventListener('change', () => Motyw.zastosuj());
    else if (czujnik.addListener) czujnik.addListener(() => Motyw.zastosuj());
  } catch (e) { /* bez tego motyw po prostu nie zmieni się w locie */ }
  // Personalizacja (motyw, tryb, wielkość tekstu) — na każdym urządzeniu, od pierwszego obrazu.
  Personalizacja.zastosuj();
  dopasujTytul();

  window.addEventListener('online', () => { odswiezStanSieci(); synchronizuj(); });
  // Bez argumentu: zdarzenie „offline” jako `lista` wywracało odswiezStanSieci i kierowca przy KAŻDEJ utracie zasięgu
  // dostawał czerwone „Pamięć telefonu nie odpowiada…” (przegląd 2026-12-05).
  window.addEventListener('offline', () => { odswiezStanSieci(); });
  setInterval(() => { if (navigator.onLine) { synchronizuj(); sprawdzZdarzenia(); } }, 25000);
  // D78: jutrzejsza trasa zawczasu (funkcja sama pilnuje: najwyżej raz na 15 min, tylko kierowca z sesją).
  setInterval(() => { if (navigator.onLine && typeof pobierzTraseNaJutro === 'function') pobierzTraseNaJutro(); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine) { synchronizuj(); sprawdzZdarzenia(); Personalizacja.odswiez().catch(() => {}); }
  });

  if ('serviceWorker' in navigator) {
    /* Aplikacja sama bierze nową wersję.

       Bez tego poprawka mogła leżeć na dysku, a przeglądarka i telefon dalej
       chodziły na starej kopii — i tak właśnie dwa razy „nie zadziałała"
       poprawka układu mapy. Service worker po instalacji nowej wersji przejmuje
       stronę (skipWaiting + clients.claim w sw.js), a wtedy przeglądarka zgłasza
       controllerchange. Wtedy przeładowujemy stronę DOKŁADNIE RAZ — strażnik
       przeladowano pilnuje, żeby nie wpaść w pętlę odświeżania.               */
    let przeladowano = false;
    // Przy PIERWSZEJ instalacji też pada controllerchange, choć nic się nie
    // zmieniło w plikach — przeładowanie byłoby wtedy tylko mignięciem ekranu.
    // Odświeżamy więc tylko wtedy, gdy stronę prowadził już jakiś worker.
    // NIE stała z chwili startu (jak hala, aktualizacja.js → prowadzona): karta
    // otwarta bez workera (pierwsze wejście, Ctrl+Shift+R) dostaje go przy
    // pierwszym controllerchange i od tej chwili każda następna zmiana to już
    // nowa wersja. Dawniej taka karta nie brała żadnej poprawki do ręcznego odświeżenia.
    let prowadzona = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!prowadzona) { prowadzona = true; return; }
      if (przeladowano) return;
      przeladowano = true;
      przeladujPoNowejWersji();
    });
    // Kursor wyszedl z pola (kierowca skonczyl pisac) — moze juz wolno.
    document.addEventListener('focusout', () => setTimeout(sprobujZaleglegoPrzeladowania, 0));
    // Dotknięcie powiadomienia przy OTWARTEJ aplikacji: sw.js nie otwiera
    // drugiego okna, tylko prosi to o pokazanie właściwego ekranu.
    if (navigator.serviceWorker.addEventListener) {
      navigator.serviceWorker.addEventListener('message', e => {
        if (e.data && e.data.typ === 'otworz') otworzAdres(e.data.adres);
      });
    }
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
      .catch(() => { /* dziala tez bez tego */ });
  }

  await odswiezStanSieci();
  if (stan.token) {
    try {
      stan.uz = await API.get('/api/ja');
      await Kolejka.zapamietaj('profil', stan.uz);
      await wejdzDoAplikacji(true);              // 22.12: start z zapamiętaną sesją (odświeżenie) — ostatni ekran wraca
      return;
    } catch (e) {
      // Rozroznienie jest tu najwazniejsze: gdy serwer odrzucil sesje,
      // API.get juz wyczyscilo token i trzeba sie zalogowac. Gdy padla sama
      // siec — token dalej jest dobry, a kierowca stoi w polu i musi wejsc.
      const profil = await Kolejka.przypomnij('profil');
      if (stan.token && profil) {
        stan.uz = profil;
        await wejdzDoAplikacji(true);
        komunikat(`Brak połączenia — pracujesz na danych z ${slowoUrzadzenia('dopelniacz')}`);
        return;
      }
    }
  }
  // D78: tryb bez połączenia przeżywa przeładowanie strony (nowa wersja, telefon zamknął kartę) — do 16 h od hasła.
  if (!stan.token) {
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
}

/* ------------------------------------------- R9: dźwięk przy OTWARTEJ aplikacji

   Push (sw.js) dzwoni tylko przy zamkniętej aplikacji, a przy otwartej sw.js go nie
   pokazuje — biuro z otwartą kartą nie słyszało nieudanej dostawy. Program w biurze
   odkłada te same zdarzenia na 10 minut (trasex.py → a_zdarzenia), a my pytamy o nie
   co 25 s (razem z wysyłką kolejki) i po powrocie na kartę. Pierwsze pytanie po
   wejściu tylko ustawia numer — start aplikacji niczego nie gra; własnych ruchów
   program nie oddaje (autor zdarzenia). Kilka naraz → jeden dźwięk, najpoważniejszy.
   Trasy: nieudana dostawa / dowód do decyzji → 'pilne', nowa albo zmieniona trasa
   kierowcy → 'info' (rodzaj wybiera program, pole „dzwiek”). */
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
      glowne.dzwiek === 'info' ? '' : 'uwaga');
    // Bieżący ekran ze świeżymi danymi — ale nie spod palca (otwarte okno, pisanie).
    const ekran = EKRANY[stan.ekran];
    if (ekran && ekran.poSynchronizacji && moznaPrzeladowac()) ekran.poSynchronizacji();
  } catch (e) {
    /* bez programu — następna próba za 25 s */
  } finally {
    stanZdarzen.wDrodze = false;
  }
}

/* Po aktualizacji aplikacji (raz na wersję i urządzenie) odrzucone zapisy, które serwer odrzucił tylko dlatego, że czegoś
   jeszcze brakowało (kod 409 — po MAKS_PROB próbach), wracają do kolejki same. Przyczyna mogła zniknąć wraz z nową wersją
   (np. punkt „nasz” bez numeru zamówienia). Nic nie ginie i nic się nie dubluje: uuid operacji zostaje ten sam, a serwer
   pamięta przyjęte numery. Zapisy odrzucone na stałe (400/404/410, „trwały” błąd) zostają na półce do decyzji człowieka. */
const KLUCZ_PONOWIEN_PO_AKTUALIZACJI = 'ponowione-po-wersji'; // przez Pamiec (dostaje przedrostek gk-trasy.)
function odrzuconeDoPonowienia(lista, uzytkownikId) {
  return (lista || []).filter(o => o && o.uuid && o.uzytkownik === uzytkownikId
    && /nie udało się wysłać \d+ razy/.test(String(o.blad || '')));
}
async function ponowOdrzuconePoAktualizacji() {
  try {
    const wersja = (typeof WERSJA_SKRYPTU === 'string') ? WERSJA_SKRYPTU : '';
    if (!wersja || !stan.uz || Pamiec.czytaj(KLUCZ_PONOWIEN_PO_AKTUALIZACJI) === wersja) return;
    const doPonowienia = odrzuconeDoPonowienia(await Kolejka.listaOdrzuconych(), stan.uz.id);
    // Wersję zapisujemy od razu: jedna próba na wersję, bez pętli, gdy przyczyna dalej jest.
    Pamiec.zapisz(KLUCZ_PONOWIEN_PO_AKTUALIZACJI, wersja);
    if (!doPonowienia.length) return;
    for (const o of doPonowienia) await Kolejka.ponow(o.uuid);
    await odswiezStanSieci();
    // 14.12.2026 (F): bez komunikatu z liczbą — ponowienie jest ciche (przyjęte zapisy pokaże zwykłe „Wysłano”).
    await synchronizuj(true);
  } catch (e) { /* dodatek: błąd (np. zablokowane IndexedDB) nie może zatrzymać wejścia do aplikacji */ }
}

/* odswiezenieStrony (22.12): wejście z zapamiętaną sesją przy starcie strony — wtedy wraca ostatni ekran (przywrocOstatniEkran);
   po logowaniu formularzem, zmianie osoby i w trybie bez połączenia z hasłem — ekran startowy roli jak dotąd. */
async function wejdzDoAplikacji(odswiezenieStrony) {
  document.getElementById('ekran-logowania').classList.add('ukryty');
  document.getElementById('aplikacja').classList.remove('ukryty');
  document.getElementById('menu-imie').textContent = stan.uz.imie;
  document.getElementById('menu-rola').textContent = etykietaRoli(stan.uz);   // 2026-11-23: rola pod imieniem, program stały
  menuDlaRoli();
  // Zanim cokolwiek narysujemy: czy przegladarka na pewno ma komplet plikow
  // z jednej wersji. Gdy nie — funkcja sama przeladuje aplikacje.
  await sprawdzSpojnoscWersji();
  await wczytajSlowniki();
  startPaskaDzwieku();
  // 10.12.2026: wygląd z konta (Panel SP na komputerze) i kropka „nowe” na dzwonku — dodatki, nie wstrzymują wejścia.
  Personalizacja.pobierz().catch(() => {});
  sprawdzNowePowiadomienia();
  synchronizuj();
  ponowOdrzuconePoAktualizacji();
  wyslijZapisyBiura();
  if (typeof pobierzTraseNaJutro === 'function') pobierzTraseNaJutro(true);   // D78: na jutro bez zasięgu
  // Zdarzenia od tej chwili — pierwsze pytanie tylko ustawia numer (start nic nie gra).
  stanZdarzen.od = null;
  sprawdzZdarzenia();
  // Aplikację otworzyło dotknięcie powiadomienia (sw.js: „./#trasa=12”) —
  // od razu właściwy ekran, a adres czyścimy, żeby odświeżenie nie wracało tam.
  const zPowiadomienia = location.hash;
  if (zPowiadomienia) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* trudno */ }
  }
  if (!otworzAdres(zPowiadomienia) && !(odswiezenieStrony && await przywrocOstatniEkran())) pokazEkran(ekranDomyslny());
  if (stan.uz.haslo_startowe && jestBiuro()) oknoStartowegoHasla();
  if (typeof pokazNoweZasady === 'function') pokazNoweZasady();     // 15.12.2026: raz na osobę (web/wz.js)
  // 16.12.2026: okno „Co nowego” raz po wydaniu + role dla Instrukcji (gk-instrukcja.js): rola, funkcje sprzedaży, „sprzedaz” = ekran Sprzedaży.
  if (window.GKCoNowego) GKCoNowego.start({ aplikacja: 'trasy', konto: stan.uz.id, role: [stan.uz.rola].concat(funkcjeSprzedazy().filter(f => f === 'handlowiec' || f === 'przedstawiciel'), maEkranSprzedazy() || tylkoSprzedaz() ? ['sprzedaz'] : []) }).catch(() => {});
}

/* Konto z Panelu przy działającym połączeniu — opis w formularzu „Zmień hasło” (nowe hasło działa wszędzie). */
function zPanelu() { return stan.uz.zrodlo === 'gk' && !!stan.uz.konta_z_panelu; }

/* Konto biura albo administratora z hasłem krótszym niż 8 znaków (w praktyce
   fabryczne „1234” konta admin) — serwer melduje to polem haslo_startowe.
   To JEDYNA reguła, o którą tu pytamy: hasło biura ma min. 8 znaków (D46).
   Kierowca i Podgląd z dawnym krótkim sekretem nie dostają tego okna (nikomu nie wymuszamy zmiany przy aktualizacji
   — logowanie bez PIN-ów 2026-11-26). Pytamy o obecne hasło, zamiast wysyłać „1234” za człowieka (zły obecny sekret
   liczy się do blokady). Zapis przez /api/zmien-haslo (konto tutejsze — jego jedyny sekret). */
function oknoStartowegoHasla() {
  if (!kontoBiura()) return;                // kierowca i podgląd: bez okna
  okno({
    tytul: 'Ustaw nowe hasło',
    tresc: `<div class="wstega uwaga">Hasło tego konta ma mniej niż 8 znaków
        (np. fabryczne <b>1234</b>). Hasło konta biura ma mieć co najmniej 8 znaków.</div>
      <label>Obecne hasło
        <input id="sh-stary" type="password" inputmode="text"
               autocomplete="current-password" maxlength="128"></label>
      <label>Nowe hasło (min. 8 znaków)
        <input id="sh-nowe" type="password" inputmode="text"
               autocomplete="new-password" maxlength="128"></label>
      <label>Powtórz nowe hasło
        <input id="sh-powtorz" type="password" inputmode="text"
               autocomplete="new-password" maxlength="128"></label>`,
    przyciski: [
      { napis: 'Później', klik: z => z() },
      { napis: 'Zmień teraz', klasa: 'glowny', klik: async z => {
        const stary = document.getElementById('sh-stary').value;
        const nowe = document.getElementById('sh-nowe').value;
        if (nowe !== document.getElementById('sh-powtorz').value) {
          komunikat('Hasła się nie zgadzają', 'blad');
          return;
        }
        const w = await sprobuj(() => API.post('/api/zmien-haslo', { stare: stary, nowe }), 'Hasło zmienione');
        if (!w) return;
        if (w.token) { stan.token = w.token; Pamiec.zapisz('token', w.token); }
        stan.uz.haslo_startowe = false;
        z();
      } },
    ],
  });
}

document.addEventListener('DOMContentLoaded', uruchom);
