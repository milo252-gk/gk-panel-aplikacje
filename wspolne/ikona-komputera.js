/* Ikona aplikacji na komputerze (właściciel 21.12.2026: „rysunek za mały, za dużo białego tła”).
   Chrome na Macu kładzie do Docka ikonę „maskable” z manifestu i pokazuje CAŁY plik w zaokrąglonym kwadracie. Plik dla
   Androida ma rysunek zmniejszony do strefy bezpiecznej koła (telefon może go przyciąć), więc w Docku wyglądał na mały.
   Komputer dostaje więc manifest-komputer.webmanifest: te same pola, inna tylko ikona maskable (duży rysunek jak na iPhonie).
   Ten sam adres, start_url i scope — zainstalowana aplikacja zostaje tą samą aplikacją (jak manifest-biuro w GK Strefa Płyt).
   Komputer = główny wskaźnik to myszka (pointer: fine, hover), ekran szerszy niż 900 px i nie Android ani Chromebook
   (te przycinają ikonę do koła — zostają przy pliku ze strefą bezpieczną). Wybór raz, przy wczytaniu strony.
   Ładowany ZARAZ PO <link rel="manifest"> (bez skryptów w treści — CSP script-src 'self'); ta sama reguła w index.html
   GK Strefa Płyt, GK Flota i GK Szkolenia. */
(function () {
  try {
    var pasuje = function (q) { return window.matchMedia(q).matches; };
    var ekran = Math.max(window.screen && screen.width || 0, window.screen && screen.height || 0);
    var ua = (window.navigator && window.navigator.userAgent) || '';
    var komputer = typeof window.matchMedia === 'function' && pasuje('(pointer: fine)')
      && pasuje('(hover: hover)') && ekran > 900 && !/Android|CrOS/.test(ua);
    if (!komputer) return;
    var l = document.querySelector('link[rel=manifest]');
    if (l) l.setAttribute('href', String(l.getAttribute('href') || '').replace('manifest.webmanifest', 'manifest-komputer.webmanifest'));
  } catch (e) { /* starsza przeglądarka: zostaje manifest telefonu */ }
})();
