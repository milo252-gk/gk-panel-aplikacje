/* Service worker — dzieki niemu aplikacja otwiera sie w telefonie bez zasiegu.
   Trzyma kopie samego programu (HTML, style, skrypty). Danych nie buforuje
   tutaj — od tego jest IndexedDB w kolejka.js.

   W tym programie to nie jest wygoda, tylko warunek dzialania: kierowca robi
   obchod auta na placu, w hali albo na parkingu pod lasem, gdzie firmowe wifi
   nie siega, a zasieg komorkowy bywa jednokreskowy. Program ma sie tam otworzyc
   i przyjac komplet zdjec.                                                   */

const WERSJA = 'flotex-eb24104a7137';

/* Zasoby wołamy ZE STEMPLEM wersji w adresie (?v=...). To jedyne, czego żadna
   pamięć podręczna nie obejdzie: po zmianie pliku zmienia się adres, więc stara
   kopia nie ma jak zostać podana. index.html zostaje bez stempla — serwer
   oddaje go z „no-store".

   TA LISTA MUSI WYMIENIAĆ KAŻDY PLIK Z web/. Pominięcie choć jednego daje
   program, który działa przy zasięgu, a bez zasięgu nie wstaje wcale — i to
   akurat wtedy, kiedy jest potrzebny. Nowy plik dopisuje się w dwóch
   miejscach: <script>/<link> w index.html (ikony PNG — w manifest.webmanifest)
   i tutaj. Pilnują tego testy/t_web.py i zbuduj.py.                          */
const ZASOBY = [
  './style.css', './app.js', './kolejka.js', './zdjecia.js', './podpis.js',
  './skrot.js', './pojazdy.js', './przeglady.js', './kierowca.js', './awaria.js', './zaproszenie.js',
  './ustawienia.js', './konta.js', './administracja.js', './gk-dzwieki.js', './gk-reakcje.js', './gk-ikony.js', './gk-offline.js',
  './gk-pliki.js', './gk-motywy.js', './gk-personalizacja.js', './gk-motywy.css',
  './logo-strefa.svg', './logo-grzeskowiak-sp.svg', './logo-grzeskowiak-gk.svg',
  './ikona.svg', './logo-gkf.png', './instrukcja.html', './gk-instrukcja.js', './gk-instrukcja.css', './co-nowego.json', './manifest.webmanifest',
  './ikona-192.png', './ikona-512.png', './ikona-maskable-512.png', './apple-touch-icon.png', './manifest-komputer.webmanifest', './ikona-komputer-maskable-512.png',
];
const SZKIELET = ['./', './index.html'].concat(ZASOBY.map(a => a + '?v=' + WERSJA));

/* Instalacja pliku po pliku, a NIE addAll.

   addAll jest wszystko-albo-nic: jedno nieudane pobranie (a firmowe wifi na
   hali potrafi mrugnąć) unieważnia całą instalację. Nowy worker wtedy nigdy nie
   wchodzi, stary dalej rządzi i podaje starą kopię programu — i dokładnie tak
   wygląda „poprawka nie dotarła". Przy allSettled brak jednego pliku nie
   blokuje wersji: kopia będzie niepełna, a brakujące pliki i tak przyjdą
   z sieci, bo tryb jest „najpierw sieć".                                     */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(WERSJA)
    .then(c => Promise.allSettled(SZKIELET.map(adres => c.add(adres))))
    .then(() => self.skipWaiting()));
});

/* Sprzątamy WYŁĄCZNIE własne stare pamięci („flotex-…”). Pamięć podręczna jest
   wspólna dla całego źródła, a na GitHub Pages (D33) pod tym samym
   https://milo252-gk.github.io stoją też GK Trasy i aplikacje hali. Kasowanie
   „wszystkiego poza moją wersją” zabierałoby im tryb offline przy każdej
   aktualizacji floty — a one robiłyby to samo nam.                           */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(klucze => Promise.all(klucze.filter(k => k.startsWith('flotex-') && k !== WERSJA)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* Powiadomienia przy ZAMKNIĘTEJ aplikacji (Web Push) — ten sam sposób co hub
   Panel Zarządczy GK (wspolne/klient/hala-push-sw.js).

   Program wysyła push BEZ treści (szyfrowanie treści wymagałoby bibliotek spoza
   Pythona), więc tutaj po jego otrzymaniu pytamy program „co nowego” adresem
   subskrypcji i dopiero wtedy pokazujemy powiadomienie.

   Gdzie stoi program: aplikacja z GitHub Pages ma obok siebie adres.json z adresem
   programu w biurze (tak jak app.js). Otwarta wprost z programu nie ma tego pliku —
   program oddaje wtedy stronę aplikacji zamiast JSON-a — a dane są pod tym samym
   adresem co worker.                                                          */
const LIMIT_SIECI_MS = 5000;           // szkielet aplikacji: tyle czekamy na sieć, potem kopia
const LIMIT_PUSH_MS = 8000;            // adres.json i „co nowego” przy pushu — bez internetu nie wiszą

/* fetch z limitem czasu (zwykły adres, nie nawigacja — tylko takie wołamy z workera poza szkieletem). */
async function pobierzZLimitem(adres, opcje, limitMs) {
  if (typeof AbortController === 'undefined') return fetch(adres, opcje);
  const kontroler = new AbortController();
  const zegar = setTimeout(() => kontroler.abort(), limitMs);
  try {
    return await fetch(adres, Object.assign({}, opcje, { signal: kontroler.signal }));
  } finally {
    clearTimeout(zegar);
  }
}

/* Wyścig sieci z kopią (etap 3, 2026-11-09). „Najpierw sieć” bez limitu znaczyło: wifi jest, internetu
   brak → plik wisi, aż przeglądarka się podda, i aplikacja nie startuje, choć kopia leży w pamięci.
   Sieć, która odpowie w limicie (także błędem 404), wygrywa jak dotąd. Gdy limit minie, a kopia jest —
   oddajemy kopię, a spóźnioną odpowiedź sieci i tak zapisujemy do pamięci (następny start będzie świeży).
   Gdy kopii nie ma, czekamy na sieć jak dotąd. */
async function wyscigSieciZKopia(siec, zKopii, limitMs) {
  const wynik = await Promise.race([
    siec.then(odp => ({ odp }), blad => ({ blad })),
    new Promise(ok => setTimeout(() => ok({ czas: true }), limitMs)),
  ]);
  if (wynik.odp) return wynik.odp;
  const kopia = await zKopii().catch(() => undefined);
  if (kopia) return kopia;
  if (wynik.blad) throw wynik.blad;
  return siec;
}

async function adresDanych() {
  try {
    const odp = await pobierzZLimitem(new URL('adres.json', self.registration.scope).href + '?t=' + Date.now(),
                                    { cache: 'no-store' }, LIMIT_PUSH_MS);
    if (odp.ok) {
      const opis = await odp.json();
      if (opis && typeof opis.api === 'string' && /^https?:\/\//.test(opis.api)) {
        return opis.api.replace(/\/+$/, '');
      }
    }
  } catch (e) { /* brak pliku albo nie-JSON = dane pod adresem aplikacji */ }
  return self.location.origin;
}

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let wiadomosci = [];
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const odp = await pobierzZLimitem((await adresDanych()) + '/api/push/co-nowego', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub ? sub.endpoint : '' }) }, LIMIT_PUSH_MS);
      if (odp.ok) wiadomosci = (await odp.json()).wiadomosci || [];
    } catch (err) { /* program nieosiągalny — i tak coś pokażemy, żeby zajrzeć do aplikacji */ }
    // Aplikacja GK Flota jest na ekranie — sama pyta o zdarzenia (app.js → sprawdzZdarzenia)
    // i gra dźwięk; drugie, systemowe powiadomienie tylko by dublowało (jak GK Trasy,
    // 2026-10-16). Liczy się WYŁĄCZNIE okno tej aplikacji (zakres workera): na GitHub
    // Pages wszystkie aplikacje GK mają jedno źródło, a otwarta GK Trasy nie usłyszy
    // zdarzenia floty — wtedy powiadomienie musi wyjść jak dotąd.
    const zakres = new URL(self.registration.scope).pathname;
    const okna = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (okna.some(o => o.visibilityState === 'visible' && new URL(o.url).pathname.startsWith(zakres))) return;
    // Przeglądarka wymaga powiadomienia po każdym pushu (inaczej pokaże własne,
    // po angielsku) — gdy treści nie ma, mówimy chociaż, gdzie zajrzeć.
    if (!wiadomosci.length) {
      wiadomosci = [{ tytul: 'GK Flota', tresc: 'Coś nowego we flocie — otwórz aplikację.',
                      tag: 'gk-flota' }];
    }
    // Ikona PNG: SVG w powiadomieniu nie każda przeglądarka rysuje (Android), PNG — każda.
    const ikona = new URL('./ikona-192.png', self.registration.scope).href;
    await Promise.all(wiadomosci.map(w => self.registration.showNotification(w.tytul || 'GK Flota', {
      body: w.tresc || '', tag: w.tag || 'gk-flota', renotify: true, requireInteraction: !!w.pilne,
      icon: ikona, badge: ikona, vibrate: w.pilne ? [300, 150, 300, 150, 300] : [200],
      data: { ekran: w.ekran || '' } })));
  })());
});

/* D78: powrót sieci przy ZAMKNIĘTEJ aplikacji (Background Sync — Android/Chromium; iPhone tego nie ma).
   Zapisy kierowcy czekają w IndexedDB (kolejka.js), ale token sesji leży w localStorage, którego worker nie czyta —
   a wysyłka cudzym albo żadnym tokenem nie wchodzi w grę. Dlatego worker NIE wysyła, tylko przypomina: „N zapisów
   czeka — otwórz aplikację” (tylko przy zgodzie na powiadomienia). Aplikacja na ekranie wysyła sama. Jak GK Trasy. */
self.addEventListener('sync', e => {
  if (e.tag !== 'gk-kolejka') return;
  e.waitUntil((async () => {
    const zakres = new URL(self.registration.scope).pathname;
    const okna = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (okna.some(o => o.visibilityState === 'visible' && new URL(o.url).pathname.startsWith(zakres))) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const ile = await new Promise(ok => {
      let z;
      try { z = indexedDB.open('flotex-offline'); } catch (err) { ok(0); return; }
      z.onupgradeneeded = () => { try { z.transaction.abort(); } catch (err) { /* i tak 0 */ } };
      z.onerror = () => ok(0);
      z.onsuccess = () => {
        const db = z.result;
        if (!db.objectStoreNames.contains('kolejka')) { db.close(); ok(0); return; }
        const t = db.transaction('kolejka', 'readonly');
        const r = t.objectStore('kolejka').count();
        r.onsuccess = () => { db.close(); ok(r.result || 0); };
        r.onerror = () => { db.close(); ok(0); };
      };
    });
    if (!ile) return;
    const slowo = ile === 1 ? 'zapis czeka' : (ile % 10 >= 2 && ile % 10 <= 4 && !(ile % 100 >= 12 && ile % 100 <= 14)) ? 'zapisy czekają' : 'zapisów czeka';
    const ikona = new URL('./ikona-192.png', self.registration.scope).href;
    await self.registration.showNotification('GK Flota', { body: `${ile} ${slowo} — otwórz aplikację, żeby je wysłać.`,
      tag: 'gk-flota-kolejka', icon: ikona, badge: ikona, data: { ekran: '' } });
  })());
});

/* Dotknięcie powiadomienia: otwarta aplikacja przechodzi na właściwy ekran
   (app.js słucha wiadomości „otworz”), zamknięta — otwiera się na nim (#ekran=…). */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const ekran = String((e.notification.data && e.notification.data.ekran) || '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(okna => {
    const zakres = new URL(self.registration.scope).pathname;
    const moje = okna.find(o => new URL(o.url).pathname.startsWith(zakres));
    if (moje) {
      if (ekran) moje.postMessage({ typ: 'otworz', ekran });
      return moje.focus();
    }
    const adres = new URL('./', self.registration.scope);
    if (ekran) adres.hash = 'ekran=' + encodeURIComponent(ekran);
    return self.clients.openWindow(adres.href);
  }));
});

self.addEventListener('fetch', e => {
  const adres = new URL(e.request.url);
  if (e.request.method !== 'GET') return;                 // zapisy zawsze do serwera
  if (adres.pathname.startsWith('/api/')) return;         // dane zawsze swieze

  /* Zdjęć przeglądów NIE buforujemy. Po pierwsze idą na token, który wygasa
     po pół godzinie — kopia w pamięci przeżyłaby token i podawała obrazek,
     do którego przeglądarka nie ma już prawa. Po drugie komplet zdjęć całej
     floty to setki megabajtów; telefon skasowałby wtedy pamięć aplikacji
     razem z niewysłanym przeglądem kierowcy.                                 */
  if (adres.pathname.startsWith('/pliki/')) return;

  /* adres.json — wprost do sieci, bez kopii. Aplikacja czyta go ze znacznikiem
     czasu (?t=…) przy starcie i po każdej utracie programu (zmiana adresu
     tunelu), więc każda kopia leżałaby pod innym adresem i pamięć rosłaby bez
     końca. Brak sieci aplikacja obsługuje sama — ostatnim adresem z IndexedDB. */
  if (adres.pathname.endsWith('/adres.json')) return;

  // Zapytania na zewnatrz sa obce — trzymamy sie od nich z daleka, zeby przy
  // braku sieci nie dostaly awaryjnego index.html zamiast czystego bledu.
  if (adres.origin !== self.location.origin) return;

  // Szkielet: najpierw siec (zeby poprawki dochodzily), kopia jako zabezpieczenie.
  // index.html oddajemy awaryjnie tylko przy wchodzeniu na strone — nigdy
  // w miejsce brakujacego skryptu czy obrazka.
  const siec = fetch(e.request).then(odp => {
    if (odp && odp.ok) {
      const kopia = odp.clone();
      caches.open(WERSJA).then(c => c.put(e.request, kopia)).catch(() => {});
    }
    return odp;
  });
  // Kopia awaryjna szuka NAJPIERW w pamieci biezacej wersji. Bez tego
  // caches.match przeszukuje wszystkie pamieci po kolei i przy jednym
  // mrugnieciu sieci potrafi podac plik ze starej paczki — aplikacja
  // chodzi wtedy jako mieszanka wersji i nic tego nie zglasza.
  const zKopii = () => caches.open(WERSJA).then(c => c.match(e.request))
    .then(k => k || caches.match(e.request))
    .then(k => k || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined));
  e.waitUntil(siec.catch(() => {}));        // spóźniona odpowiedź sieci i tak odświeża kopię
  e.respondWith(wyscigSieciZKopia(siec, zKopii, LIMIT_SIECI_MS));
});
