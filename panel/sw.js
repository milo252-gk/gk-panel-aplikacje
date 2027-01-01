/* Service worker Panelu — dzięki niemu Panel otwiera się bez sieci i pokazuje
   ostatni znany stan z paskiem „Brak połączenia od HH:MM” (D15). Danych tu nie
   trzymamy: stan i słowniki leżą w IndexedDB, którą prowadzi hala.js.
   Wzór: GK Flota/_zrodlo/web/sw.js (KONTRAKT §9).

   WERSJA to stempel treści plików. Liczy go i sprawdza panel/testy/testuj.py:
   po zmianie dowolnego pliku z listy uruchom `python panel/testy/testuj.py --stempel`.
   Bez nowego stempla przeglądarka nie zainstaluje nowego workera, a monitor
   w biurze bez sieci wstałby ze starą wersją.

   TA LISTA MUSI WYMIENIAĆ KAŻDY PLIK Z web/ (pilnuje tego test). Pominięty plik
   działa przy sieci, a bez niej Panel nie wstaje wcale.                        */

const WERSJA = 'panel-dede7bcbbcdf';

// Powiadomienia przy zamkniętym Panelu (2026-10-02): kierownik, który zlecił, dowiaduje się, że zlecenie jest po
// terminie (wspólna część z Liderem, UR i KJ — D28). Panel nie ma własnej obsługi dotknięcia: robi to wspólny plik
// (okno Panelu dostaje {typ:'otworz', adres:'#zlecenia'}, a gdy go nie ma, otwiera ./#zlecenia).
self.HALA_PUSH_OBSLUZ_KLIK = true;
importScripts('../wspolne/hala-push-sw.js');
// Kolejka po powrocie sieci bez otwierania aplikacji (D78, Background Sync — Android/Chromium; iPhone: przy otwarciu).
self.HALA_APLIKACJA = 'panel';
importScripts('../wspolne/hala-sync-sw.js');
// Odpowiedź „sieć albo kopia” z limitem czasu (etap 3) — wspólna dla Panelu, Lidera, UR i KJ.
importScripts('../wspolne/hala-siec-sw.js');

const ZASOBY = [
  './', './index.html', './panel.css', './panel.js', './widok.js', './administracja.js', './checklisty.js', './etykiety.js', './kody.js', './role.js', './czyszczenie.js', './wskazniki.js', './wyniki-widok.js', './kpi-zakladu.js', './praca-osob.js', './pliki-panelu.js', './eksport-okno.js', './wykresy.js', './stale.js', './kalendarz.js', './zgloszenia.js', './urlopy.js', './pilne.js', './proby.js', './instrukcja.html', './co-nowego.json', './terminal.html', './terminal.js', './rcp.js', './kamery.js', './kamery-admin.js',
  './manifest.webmanifest', './ikona.svg', './ikona-192.png', './ikona-512.png', './ikona-maskable-512.png', './apple-touch-icon.png', './manifest-komputer.webmanifest', './ikona-komputer-maskable-512.png',
  './powloka.html', '../wspolne/powloka-wejscie.js', '../wspolne/powloka.js', '../wspolne/powloka.css',
  '../wspolne/hala.js', '../wspolne/gk-motywy.js', '../wspolne/motyw.js', '../wspolne/ikona-komputera.js', '../wspolne/aktualizacja.js', '../wspolne/konto.js', '../wspolne/eksport.js', '../wspolne/miary.js', '../wspolne/wyniki.js', '../wspolne/zespol.js', '../wspolne/gk-dzwieki.js', '../wspolne/gk-ikony.js', '../wspolne/gk-instrukcja.js', '../wspolne/gk-instrukcja.css', '../wspolne/reakcje.js', '../wspolne/okna-x.js', '../wspolne/szuflada.js', '../wspolne/naglowek.js', '../wspolne/urlopy.js', '../wspolne/dzialania.js', '../wspolne/zlecenia.js', '../wspolne/hala-push-sw.js', '../wspolne/hala-sync-sw.js', '../wspolne/hala-siec-sw.js', '../wspolne/kolejka-ui.js', '../wspolne/palec.js', '../wspolne/skaner-zxing.js', '../wspolne/hala.css', '../wspolne/gk-motywy.css', '../wspolne/logo-gkf.png', '../wspolne/logo-strefa.svg',
  '../wspolne/logo-grzeskowiak-sp.svg', '../wspolne/logo-grzeskowiak-gk.svg',
  '../wspolne/skaner.js',
  '../wspolne/gk-pliki.js',
  '../wspolne/gk-kamery.js',
  '../wspolne/gk-serwer.js',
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
    .then(klucze => Promise.all(klucze.filter(k => k.startsWith('panel-') && k !== WERSJA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const adres = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (adres.origin !== self.location.origin) return;      // hub za tunelem, Pages → hub: nie nasze
  if (adres.pathname.includes('/api/')) return;           // dane i strumień zawsze z huba, nigdy z kopii
  // ../konfiguracja.json (adres huba na Pages, D33) czytamy z ?t=<czas> — każde zapytanie ma inny adres. Kopia byłaby
  // i stara, i rosła bez końca (przy padniętym tunelu ~2880 wpisów na dobę). Bez sieci hala.js bierze adres z pamięci.
  if (adres.pathname.endsWith('/konfiguracja.json')) return;

  // Najpierw sieć (poprawki docierają od razu), kopia gdy sieci nie ma ALBO nie odpowiada w 4 s (etap 3: wifi bez internetu
  // nie wiesza już otwarcia aplikacji). Logika, `cache: 'no-cache'` i kopia bieżącej wersji — wspolne/hala-siec-sw.js.
  e.respondWith(self.halaOdpowiedzSieciowa(e.request, WERSJA));
});
