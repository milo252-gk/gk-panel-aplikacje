/* Service worker Aplikacji UR — dzięki niemu aplikacja otwiera się na hali bez
   zasięgu. Danych tu nie trzymamy: kolejka, stan, brudnopisy i zdjęcia leżą
   w IndexedDB, którą prowadzi hala.js. Wzór: kj/web/sw.js, panel/web/sw.js i GK Flota (KONTRAKT §9).

   WERSJA to stempel treści plików. Liczy go i sprawdza ur/testy/testuj.py:
   po zmianie dowolnego pliku z listy uruchom `python3 ur/testy/testuj.py --stempel`.
   Bez nowego stempla przeglądarka nie zainstaluje nowego workera, a telefon
   bez sieci wstałby ze starą wersją.

   TA LISTA MUSI WYMIENIAĆ KAŻDY PLIK Z web/ (pilnuje tego test). Pominięty plik
   działa przy sieci, a bez niej aplikacja nie wstaje wcale.                    */

const WERSJA = 'ur-c0c62970c3d1';

// Dotknięcie powiadomienia (np. awaria → #awaria/<id>) obsługuje wspólny hala-push-sw.js, jak w GK Produkcja i KJ — UR miało
// własną kopię tej samej obsługi (audyt 2026-11-30).
self.HALA_PUSH_OBSLUZ_KLIK = true;
// Powiadomienia przy zamkniętej aplikacji (D28) — wspólne dla Lidera, UR i KJ.
importScripts('../wspolne/hala-push-sw.js');
// Kolejka po powrocie sieci bez otwierania aplikacji (D78, Background Sync — Android/Chromium; iPhone: przy otwarciu).
self.HALA_APLIKACJA = 'ur';
importScripts('../wspolne/hala-sync-sw.js');
// Odpowiedź „sieć albo kopia” z limitem czasu (etap 3) — wspólna dla Panelu, Lidera, UR i KJ.
importScripts('../wspolne/hala-siec-sw.js');

const ZASOBY = [
  './', './index.html', './ur.css', './ur.js', './widok.js',
  './awarie.js', './przeglady.js', './kpi.js', './plan.js', './instrukcja.html', './co-nowego.json',
  './manifest.webmanifest', './ikona.svg', './ikona-192.png', './ikona-512.png', './ikona-maskable-512.png', './apple-touch-icon.png', './manifest-komputer.webmanifest', './ikona-komputer-maskable-512.png',
  './powloka.html', '../wspolne/powloka-wejscie.js', '../wspolne/powloka.js', '../wspolne/powloka.css',
  '../wspolne/hala.js', '../wspolne/gk-motywy.js', '../wspolne/motyw.js', '../wspolne/ikona-komputera.js', '../wspolne/aktualizacja.js', '../wspolne/konto.js', '../wspolne/eksport.js', '../wspolne/miary.js', '../wspolne/wyniki.js', '../wspolne/hala-push-sw.js', '../wspolne/hala-sync-sw.js', '../wspolne/hala-siec-sw.js', '../wspolne/kolejka-ui.js', '../wspolne/palec.js', '../wspolne/zlecenia.js', '../wspolne/gk-dzwieki.js', '../wspolne/gk-ikony.js', '../wspolne/gk-instrukcja.js', '../wspolne/gk-instrukcja.css', '../wspolne/reakcje.js', '../wspolne/okna-x.js', '../wspolne/szuflada.js', '../wspolne/dzialania.js', '../wspolne/naglowek.js', '../wspolne/urlopy.js', '../wspolne/hala.css', '../wspolne/gk-motywy.css', '../wspolne/logo-gkf.png', '../wspolne/logo-strefa.svg', '../wspolne/logo-grzeskowiak-sp.svg', '../wspolne/logo-grzeskowiak-gk.svg', '../wspolne/skaner.js', '../wspolne/rdzen.js',
  '../wspolne/skaner-zxing.js',          // zapasowy dekoder (iPhone) — bez sieci też musi czytać kody
];

/* Plik po pliku (allSettled), nie addAll: jedno mrugnięcie wifi przy addAll
   unieważnia całą instalację i stara wersja zostaje na zawsze.              */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(WERSJA)
    .then(c => Promise.allSettled(ZASOBY.map(adres => c.add(new Request(adres, { cache: 'no-cache' })))))
    .then(() => self.skipWaiting()));
});

/* Stare kopie kasujemy dopiero, gdy nowa jest zainstalowana — czyli nigdy bez sieci. */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(klucze => Promise.all(klucze.filter(k => k.startsWith('ur-') && k !== WERSJA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const adres = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (adres.origin !== self.location.origin) return;      // hub za tunelem, Pages → hub: nie nasze
  if (adres.pathname.includes('/api/')) return;           // dane, zdjęcia i strumień zawsze z huba, nigdy z kopii
  // ../konfiguracja.json (adres huba na Pages, D33) czytamy z ?t=<czas> — każde zapytanie ma inny adres. Kopia byłaby
  // i stara, i rosła bez końca (przy padniętym tunelu ~2880 wpisów na dobę). Bez sieci hala.js bierze adres z pamięci.
  if (adres.pathname.endsWith('/konfiguracja.json')) return;

  // Najpierw sieć (poprawki docierają od razu), kopia gdy sieci nie ma ALBO nie odpowiada w 4 s (etap 3: wifi bez internetu
  // nie wiesza już otwarcia aplikacji). Logika, `cache: 'no-cache'` i kopia bieżącej wersji — wspolne/hala-siec-sw.js.
  e.respondWith(self.halaOdpowiedzSieciowa(e.request, WERSJA));
});
