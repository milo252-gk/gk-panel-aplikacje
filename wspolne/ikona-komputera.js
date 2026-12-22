/* Ikona aplikacji na komputerze (właściciel 21.12.2026: „rysunek za mały, za dużo białego tła”).
   Chrome i Safari na Macu kładą do Docka ikonę „maskable” z manifestu i pokazują CAŁY plik w zaokrąglonym kwadracie. Plik
   dla Androida ma rysunek zmniejszony do strefy bezpiecznej koła (telefon może go przyciąć), więc w Docku wyglądał na mały.
   manifest-komputer.webmanifest: te same pola, inna tylko ikona maskable (duży rysunek jak na iPhonie). Ten sam adres,
   start_url i scope — zainstalowana aplikacja zostaje tą samą aplikacją (jak manifest-biuro w GK Strefa Płyt).
   Od 21.12.2026 (wieczór) strona WSKAZUJE manifest komputera w samym <link>, a ten skrypt podmienia go na manifest telefonu:
   Safari na Macu („Dodaj do Docka”) bierze manifest z kodu strony i nie widzi podmiany skryptem (Info.plist zainstalowanej
   aplikacji: WKManifestURL = manifest.webmanifest mimo podmiany), a Chrome — także na Androidzie — czyta link w chwili
   instalacji, więc telefon dostaje swój plik. iPhone bierze apple-touch-icon albo plik komputera — w obu ten sam duży rysunek, maska iOS niczego nie obcina.
   Telefon = nie komputer; komputer = główny wskaźnik to myszka (pointer: fine, hover), ekran szerszy niż 900 px i nie
   Android ani Chromebook (te przycinają ikonę do koła — zawsze plik ze strefą bezpieczną). Wybór raz, przy wczytaniu strony.
   Ładowany ZARAZ PO <link rel="manifest"> (bez skryptów w treści — CSP script-src 'self'); ta sama reguła w index.html
   GK Strefa Płyt, GK Flota i GK Szkolenia. */
(function () {
  var l = document.querySelector('link[rel=manifest]');
  var naTelefon = function () {
    if (l) l.setAttribute('href', String(l.getAttribute('href') || '').replace('manifest-komputer.webmanifest', 'manifest.webmanifest'));
  };
  try {
    var pasuje = function (q) { return window.matchMedia(q).matches; };
    var ekran = Math.max(window.screen && screen.width || 0, window.screen && screen.height || 0);
    var ua = (window.navigator && window.navigator.userAgent) || '';
    var komputer = typeof window.matchMedia === 'function' && pasuje('(pointer: fine)')
      && pasuje('(hover: hover)') && ekran > 900 && !/Android|CrOS/.test(ua);
    if (!komputer) naTelefon();
  } catch (e) { naTelefon(); /* w razie wątpliwości plik ze strefą bezpieczną — nic nie zostanie przycięte */ }
})();
