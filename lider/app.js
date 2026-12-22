/* Aplikacja Lidera — rdzeń: logowanie, linia, ekrany, pasek połączenia, okno,
   komunikaty, brudnopisy formularzy i powiadomienia.

   Ten plik jest UMOWĄ dla pozostałych (awarie.js, jakosc.js, zmiana.js,
   formularze.js): zakłada globalny obiekt Lider z narzędziami i rejestrem
   ekranów. Pliki ekranów niczego z tego nie robią po swojemu.

   Całą łączność, pracę bez sieci i pamięć w telefonie daje hala.js — tu nie ma
   ani jednego własnego zapytania do /api/ i żadnej własnej IndexedDB (pilnuje tego test). */

(function () {
  'use strict';

  const W = window.LiderWidok;
  const $ = id => document.getElementById(id);
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const START = Date.now(), LASKA_MS = 5000;

  const hala = Hala.utworz({ aplikacja: 'lider',
    typy: ['zmiana_linii', 'awaria', 'proba', 'alert', 'reklamacja', 'bhp_zgloszenie', 'zlecenie', 'zgloszenie', 'narzedzia'], dni: 3 });

  // localStorage tylko przez te funkcje: w Safari prywatnym sam dostęp rzuca wyjątkiem (KONTRAKT §9: prefiks hala.lider.).
  const pamiec = {
    czytaj(k) { try { return localStorage.getItem('hala.lider.' + k); } catch (e) { return null; } },
    zapisz(k, v) { try { localStorage.setItem('hala.lider.' + k, v); } catch (e) { /* bez pamięci też działa */ } },
    usun(k) { try { localStorage.removeItem('hala.lider.' + k); } catch (e) { /* nic */ } },
  };

  const Lider = window.Lider = {
    hala, W, $, esc, pamiec,
    ik: (nazwa, rozmiar) => (window.GKIkony && window.GKIkony.html(nazwa, rozmiar) ? `<span class="ik">${window.GKIkony.html(nazwa, rozmiar)}</span>` : ''),   // ikona liniowa z gk-ikony.js w <span class="ik"> (puste bez pliku ikon)
    ekrany: {},                 // nazwa -> { rysuj() } — wypełniają pliki ekranów
    wezwania: [],               // funkcje -> [{ klasa, html, akcja }] — pasek wezwań nad każdym ekranem
    poRysowaniu: [],            // funkcje wołane po każdym przerysowaniu (np. ekran blokujący alertu)
    stan: { ekran: 'zmiana', linia: null, kolejka: { oczekuje: 0, moje: 0, odrzucone: 0 }, konflikty: [],
            // „Przyjmuję zlecenia”: powody odrzucenia przyjęcia z huba (id zlecenia → powód), zdjęta blokada (klucz zmiany) i dotknięcia
            // zablokowanej pozycji (klucz zmiany → ile razy) — tylko w pamięci tej karty, bez klucza localStorage.
            przyjecie: { odrzucone: {}, bez: {}, dotkniecia: {} } },
  };
  /* D92: zalogowana osoba z Magazynu (W.profilMagazynu) — profil Magazynu: Zmiana, Zlecenia i Awarie (wózki) bez linii; bez Jakości i Raportu zmiany (RCP „Ludzie ze zmiany” w Więcej jak u Lidera).
     Ekrany, wezwania i powiadomienia produkcji pytają o to tutaj (awarie.js, jakosc.js). */
  Lider.magazyn = () => hala.zalogowany() && W.profilMagazynu(hala.pracownik);
  // 17.12.2026: „Spedycja” tylko dla ról z W.mozeSpedycje (Lider Magazynu, Kierownik zakładu, Menedżer) — serwer i tak odpowie innym 403.
  Lider.ekranDostepny = nazwa => !W.ukryteEkrany(hala.pracownik).includes(nazwa) && (nazwa !== 'rcp' || W.mozeRcp(hala.pracownik))
    && (nazwa !== 'spedycja' || W.mozeSpedycje(hala.pracownik));

  // ------------------------------------------------------------ komunikaty

  /* Krótki komunikat na dole ekranu. rodzaj: ok | blad | info. Błędy wiszą dłużej.
     klucz (np. id awarii): nowy komunikat o tym samym podmienia poprzedni — przy szybkich zmianach
     statusu dymki nie piętrzą się nad listą. Naraz widać najwyżej MAKS_KOMUNIKATOW, najstarszy znika. */
  const MAKS_KOMUNIKATOW = 2;
  Lider.komunikat = (tekst, rodzaj, klucz) => {
    const pudlo = $('komunikaty');
    if (klucz) for (const s of pudlo.querySelectorAll('.komunikat')) if (s.dataset.klucz === klucz) s.remove();
    const el = document.createElement('div');
    el.className = 'komunikat ' + (rodzaj || 'info');
    el.textContent = tekst;
    if (klucz) el.dataset.klucz = klucz;
    pudlo.appendChild(el);
    // Moje konto i Mój zespół to <dialog> w warstwie górnej — bez popovera dymek („Powiadomienia włączone”, błąd)
    // leżał pod zasłoną okna. Jak UR.komunikat (hala.css → .komunikaty, popover="manual" w index.html).
    if (pudlo.showPopover) { try { pudlo.hidePopover(); } catch (e) { /* nie był otwarty */ } try { pudlo.showPopover(); } catch (e) { /* stara przeglądarka */ } }
    while (pudlo.children.length > MAKS_KOMUNIKATOW) pudlo.firstElementChild.remove();
    setTimeout(() => el.classList.add('znika'), rodzaj === 'blad' ? 7000 : 4000);   // jak w każdej aplikacji GK
    setTimeout(() => el.remove(), rodzaj === 'blad' ? 7600 : 4100);
  };

  /* Skan kodu maszyny (obchód, próba, awaria). Kod wpisany ręcznie („WT-01”, małymi literami) działa jak skan naklejki
     HALA:M:WT-01 (W.kodZeSkanu). Zły kod nie zamyka sprawy: okno skanera wraca od razu z błędem w tytule — wcześniej
     skaner się zamykał, dymek znikał, a lider musiał od nowa szukać przycisku. sprawdz(tekst) → { ok, powod, … }.
     Zwraca { tekst, …wynik sprawdz } albo null (Anuluj). */
  Lider.skanujKod = async (opcje, sprawdz) => {
    let blad = null;
    for (;;) {
      const surowy = await HalaSkaner.skanuj(Object.assign({}, opcje, blad ? { tytul: blad } : {}));
      if (!surowy) return null;
      const tekst = W.kodZeSkanu(surowy, hala.slowniki);
      const wynik = sprawdz(tekst);
      if (wynik.ok) return Object.assign({ tekst }, wynik);
      blad = wynik.powod;
      try { if (navigator.vibrate) navigator.vibrate([100, 60, 100, 60, 100]); } catch (e) { /* bez wibracji */ }
    }
  };

  /* Błędy przeglądarki są po angielsku, a czyta je lider na hali — tłumaczymy w jednym miejscu. */
  Lider.poLudzku = e => {
    if (!e || e instanceof TypeError || !e.kod) return 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.';
    if (e.kod === 403) return 'To konto nie ma dostępu do GK Produkcja. Poproś Kierownika zakładu o funkcję Lider Produkcji GK, Mistrz Produkcji GK, Lider Produkcji SP, Lider Magazynu albo Pracownik Magazynu.';
    // 400/401/429: hub mówi po polsku i wprost, co zrobić (złe imię i nazwisko albo hasło, pauza po złych próbach…).
    return e.message || 'Coś poszło nie tak. Spróbuj jeszcze raz.';
  };

  /* Zapis zdarzenia. Wraca od razu (kolejka w telefonie); błąd dotyczy tylko samego telefonu. */
  Lider.zapisz = async (typ, obiekt, dane) => {
    try {
      return await hala.zapisz(typ, obiekt, dane);
    } catch (e) {
      Lider.komunikat(W.tekstBleduZapisu(e), 'blad');      // test 19.12: brak zdjęcia czy podgląd Prezesa to nie wina urządzenia
      return null;
    }
  };

  /* Komunikat po zapisie: z siecią „wysłane”, bez niej — uczciwie, że czeka na tym urządzeniu. */
  Lider.poZapisie = tekst => {
    const online = hala.polaczenie.online && hala.polaczenie.strumien;
    Lider.komunikat(online ? tekst : tekst + ' — zapisane na tym urządzeniu, wyślę po powrocie sieci', 'ok');
  };

  /* Usuwa puste pola — hub i tak traktuje "" jak brak, a raport i Panel są czytelniejsze. */
  Lider.bezPustych = obj => {
    const w = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === '' || v === null || v === undefined) continue;
      if (Array.isArray(v) && !v.length) continue;
      if (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) continue;
      w[k] = v;
    }
    return w;
  };

  // ------------------------------------------------------------ okno (formularze)

  let oknoZamykanie = null;

  /* Jedno okno naraz. opcje: { tytul, html, poOtwarciu(el), przyZamknieciu(), klucz, parametry }.
     klucz + parametry pozwalają otworzyć okno ponownie po zamknięciu karty (Lider.oknaPoStarcie). */
  Lider.okno = opcje => {
    if (oknoZamykanie) { const f = oknoZamykanie; oknoZamykanie = null; f(); }
    $('okno-tytul').textContent = opcje.tytul || '';
    const tresc = $('okno-tresc');
    tresc.innerHTML = opcje.html || '';
    tresc.scrollTop = 0;
    $('okno').hidden = false;
    document.body.classList.add('z-oknem');
    oknoZamykanie = opcje.przyZamknieciu || (() => {});
    if (opcje.klucz) hala.brudnopis.zapisz('okno', { klucz: opcje.klucz, parametry: opcje.parametry || {} });
    else hala.brudnopis.usun('okno');
    if (opcje.poOtwarciu) opcje.poOtwarciu(tresc);
    return tresc;
  };

  /* Pytanie tak/nie w oknie aplikacji (jak UR.potwierdz i KJ.potwierdz) — zamiast confirm() przeglądarki,
     który na telefonie wygląda obco i podpisuje się adresem strony. Zamknięcie okna (przycisk zamknij, Esc) = „nie”. */
  Lider.potwierdz = (tytul, tresc, tak, nie) => new Promise(ok => {
    let wynik = false;
    Lider.okno({
      tytul,
      html: `<p>${esc(tresc)}</p><div class="przyciski-rzad"><button type="button" data-odp="nie">${esc(nie || 'Anuluj')}</button>
        <button type="button" class="glowny" data-odp="tak">${esc(tak || 'Tak')}</button></div>`,
      poOtwarciu: el => el.querySelectorAll('[data-odp]').forEach(b => b.addEventListener('click', () => {
        wynik = b.dataset.odp === 'tak';
        Lider.zamknijOkno();
      })),
      przyZamknieciu: () => ok(wynik),
    });
  });

  Lider.zamknijOkno = () => {
    $('okno').hidden = true;
    document.body.classList.remove('z-oknem');
    $('okno-tresc').innerHTML = '';
    hala.brudnopis.usun('okno');
    if (oknoZamykanie) { const f = oknoZamykanie; oknoZamykanie = null; f(); }
  };
  Lider.oknoOtwarte = () => !$('okno').hidden;

  // Okna, które umieją wstać po zamknięciu karty (rejestrują je pliki formularzy): klucz -> fn(parametry).
  Lider.oknaPoStarcie = {};

  /* Pytanie z odpowiedzią tekstową (np. powód pominięcia). Zwraca tekst albo null.
     pole = [typ zdarzenia, pole] — limit znaków z kontraktu, ten sam co w hubie (W.maksPola): dłuższy tekst hub
     odrzuca, a lider traci to, co wpisał. maxlength nie pozwala wpisać więcej, licznik pokazuje, ile zostało. */
  Lider.zapytaj = ({ tytul, pytanie, podpowiedz, przycisk, wymagane, klasa, pole }) => new Promise(ok => {
    let odp = null;
    const maks = W.maksPola(hala.kontrakt, (pole || [])[0], (pole || [])[1]);
    Lider.okno({
      tytul,
      html: `<form class="formularz" id="f-pytanie" novalidate>
        ${pytanie ? `<p>${esc(pytanie)}</p>` : ''}
        <textarea name="tekst" rows="3" maxlength="${maks}" placeholder="${esc(podpowiedz || '')}" ${wymagane ? 'required' : ''}></textarea>
        <small class="slaby licznik-znakow" aria-live="polite">${esc(W.licznikZnakow('', maks))}</small>
        <p class="blad" data-z="blad" hidden></p>
        <button class="${klasa || 'glowny'} szeroki" type="submit">${esc(przycisk || 'OK')}</button>
      </form>`,
      poOtwarciu: el => {
        const f = el.querySelector('form');
        const licznik = f.querySelector('.licznik-znakow'), blad = f.querySelector('[data-z=blad]');
        f.tekst.focus();
        f.tekst.addEventListener('input', () => { licznik.textContent = W.licznikZnakow(f.tekst.value, maks); blad.hidden = true; });
        f.addEventListener('submit', ev => {
          ev.preventDefault();
          const w = W.sprawdzOdpowiedz(f.tekst.value, { wymagane, maks });
          if (w.blad) { blad.textContent = w.blad; blad.hidden = false; f.tekst.focus(); return; }
          odp = w.tekst;
          Lider.zamknijOkno();
        });
      },
      przyZamknieciu: () => ok(odp),
    });
  });

  // ------------------------------------------------------------ brudnopisy formularzy

  /* Formularz z ciągłym auto-zapisem (KONTRAKT §9). Stan formularza to zwykły obiekt `dane`;
     pola z atrybutem name wiążą się z nim same, resztę (zdjęcia, przyciski wyboru) moduł
     zmienia w `dane` i woła zmieniono(). Brudnopis znika dopiero po `await hala.zapisz`.   */
  Lider.formularz = async (klucz, domyslne) => {
    const zapisany = await hala.brudnopis.odczytaj(klucz);
    const dane = Object.assign({}, domyslne || {}, zapisany || {});
    const f = {
      dane, odtworzony: !!zapisany,
      zmieniono() { hala.brudnopis.zapisz(klucz, dane); },
      usun() { return hala.brudnopis.usun(klucz); },
      powiaz(el) {
        for (const pole of el.querySelectorAll('[name]')) {
          const n = pole.name;
          if (dane[n] !== undefined && dane[n] !== null) {
            if (pole.type === 'checkbox') pole.checked = !!dane[n]; else pole.value = dane[n];
          }
          const zmiana = () => { dane[n] = pole.type === 'checkbox' ? pole.checked : pole.value; f.zmieniono(); };
          pole.addEventListener('input', zmiana);
          pole.addEventListener('change', zmiana);
        }
      },
    };
    return f;
  };

  // ------------------------------------------------------------ zdjęcia

  /* Pole zdjęć: miniatury + „Dodaj zdjęcie”. lista = tablica id (hala.dodajPlik), zmieniana w miejscu.
     K-H1 (wybór właściciela 2026-12-07): ten sam przycisk co w UR, KJ i oknach wspólnych (.hala-dodaj-zdjecie z hala.css — aparat obok
     napisu „Dodaj zdjęcie”); pole z własną etykietą („Zdjęcie przewodnika”) dostaje „Dodaj zdjęcie przewodnika”. */
  Lider.poleZdjec = (kontener, lista, naZmiane, opcje) => {
    const o = Object.assign({ maks: 6, etykieta: 'Zdjęcie' }, opcje || {});
    const napis = 'Dodaj ' + String(o.etykieta || 'Zdjęcie').replace(/^Zdjęcie/, 'zdjęcie');
    async function rysuj() {
      // Błąd odczytu jednego podglądu nie może zostawić pola bez przycisku „Zdjęcie” (wcześniej odrzucona obietnica przerywała rysowanie).
      const miniatury = await Promise.all(lista.map(async id => `<figure class="miniatura">
        <img src="${esc(await hala.adresPliku(id).catch(() => ''))}" alt="Zdjęcie">
        <button type="button" class="usun" data-usun="${esc(id)}" aria-label="Usuń zdjęcie">${Lider.ik('zamknij', 18)}</button></figure>`));
      kontener.innerHTML = `<div class="zdjecia">${miniatury.join('')}
        ${lista.length < o.maks ? `<label class="hala-dodaj-zdjecie">${window.GKIkony ? `<span class="hala-ikona" aria-hidden="true">${window.GKIkony.html('aparat', 20)}</span>` : ''}${esc(napis)}
          <input type="file" accept="image/*" capture="environment" hidden></label>` : ''}</div>`;
      const input = kontener.querySelector('input[type=file]');
      if (input) input.addEventListener('change', async () => {
        const plik = input.files && input.files[0];
        if (!plik) return;
        try {
          lista.push(await hala.dodajPlik(plik));
          naZmiane();
        } catch (e) {
          Lider.komunikat(e.message || 'Nie udało się dodać zdjęcia. Spróbuj jeszcze raz.', 'blad');
        }
        rysuj();
      });
      for (const b of kontener.querySelectorAll('[data-usun]')) {
        b.addEventListener('click', () => {
          const i = lista.indexOf(b.dataset.usun);
          if (i >= 0) lista.splice(i, 1);
          hala.usunPlik(b.dataset.usun).catch(() => {});      // etap 3: usunięcie zdjęcia naprawdę usuwa plik z telefonu, nie tylko z listy
          naZmiane();
          rysuj();
        });
      }
    }
    rysuj();
  };

  /* Zdjęcia do obejrzenia (alert, reklamacja) — adresy lokalne albo z huba. */
  Lider.galeria = async (kontener, lista, podpis) => {
    if (!lista || !lista.length) { kontener.innerHTML = ''; return; }
    // Adres raz na zdjęcie; błąd odczytu jednego podglądu nie może zostawić pustej galerii (jak Lider.poleZdjec).
    const img = await Promise.all(lista.map(async id => {
      const u = esc(await hala.adresPliku(id).catch(() => ''));
      return `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(podpis || 'Zdjęcie')}"></a>`;
    }));
    kontener.innerHTML = `${podpis ? `<div class="podpis">${esc(podpis)}</div>` : ''}<div class="galeria">${img.join('')}</div>`;
    // 14.12.2026 (właściciel, jak Panel SP i GK Flota): dotknięcie zdjęcia = powiększenie NAD oknem (raport Kontroli Jakości
    // otwiera się w oknie), a nie nowa karta przeglądarki, z której na telefonie trudno wrócić. Ctrl/Shift+klik — karta jak dotąd.
    const linki = Array.from(kontener.querySelectorAll('.galeria a'));
    linki.forEach((a, i) => a.addEventListener('click', e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      Lider.powiekszenie(linki.map(x => ({ adres: x.getAttribute('href'), podpis: podpis || 'Zdjęcie' })), i, a);
    }));
  };

  /* Powiększenie zdjęcia (wzór: Panel SP oknoPowiekszenia, GK Flota Zdjecia.podglad): <dialog>.showModal() w warstwie górnej
     przeglądarki — ponad oknem aplikacji, które zostaje pod spodem z tym samym przewinięciem; zamknięcie wraca fokusem na
     zdjęcie. Kilka zdjęć: strzałki (przyciski, klawisze strzałek, przesunięcie palcem) i licznik „2 z 5”. Esc zamyka tylko powiększenie.
     lista = [{ adres, podpis }], nr = które otworzyć, zrodlo = element, na który wraca fokus. Zwraca funkcję zamykającą.
     opcje.przyblizanie (1.49.0, zdjęcia WZ w Spedycji — magazynier sprawdza numer i pozycje): dwa palce albo kółko myszy przybliżają (do pięciu razy),
     przybliżone zdjęcie przesuwa się palcem/myszą, dwuklik przełącza między zwykłym widokiem a 2,5 raza; dotknięcie zdjęcia wtedy go nie zamyka (Zamknij, Esc, tło). */
  Lider.powiekszenie = (lista, nr, zrodlo, opcje) => {
    const zZoomem = !!(opcje && opcje.przyblizanie);
    if (!lista || !lista.length) return null;
    const stare = document.getElementById('podglad-zdjecia');
    if (stare && stare._zamknij) stare._zamknij(); else if (stare) stare.remove();
    let biezacy = Math.min(Math.max(0, nr || 0), lista.length - 1);
    const wiele = lista.length > 1;
    const zDialogiem = typeof document.createElement('dialog').showModal === 'function';
    const tlo = document.createElement(zDialogiem ? 'dialog' : 'div');
    tlo.id = 'podglad-zdjecia';
    tlo.className = 'podglad-zdjecia' + (zZoomem ? ' przyblizanie' : '');
    if (!zDialogiem) { tlo.setAttribute('role', 'dialog'); tlo.setAttribute('aria-modal', 'true'); }
    const strzalka = (krok, ikona, opis) => `<button type="button" class="maly podglad-strzalka" data-krok="${krok}"
      aria-label="${opis}" title="${opis}">${Lider.ik(ikona, 20)}</button>`;
    tlo.innerHTML = `<div class="podglad-pasek"><span class="podglad-podpis"></span>
        ${wiele ? '<span class="podglad-licznik" aria-live="polite"></span>' : ''}
        <button type="button" class="maly" id="podglad-zamknij">${Lider.ik('zamknij', 18)}Zamknij</button></div>
      <div class="podglad-ramka">${wiele ? strzalka(-1, 'szewron-lewo', 'Poprzednie zdjęcie') : ''}<img alt="">${
        wiele ? strzalka(1, 'szewron-prawo', 'Następne zdjęcie') : ''}</div>`;
    const obraz = tlo.querySelector('img');
    // Przybliżenie: skala i przesunięcie (px) zdjęcia; nowe zdjęcie (strzałki) wraca do zwykłego widoku.
    const zoom = { s: 1, x: 0, y: 0, palce: new Map(), start: null, gest: false };
    const ustawZoom = (s, x, y) => {
      zoom.s = Math.min(5, Math.max(1, s));
      const r = obraz.getBoundingClientRect(), mx = (r.width / zoom.s) * (zoom.s - 1) / 2, my = (r.height / zoom.s) * (zoom.s - 1) / 2;
      zoom.x = zoom.s === 1 ? 0 : Math.min(mx, Math.max(-mx, x));
      zoom.y = zoom.s === 1 ? 0 : Math.min(my, Math.max(-my, y));
      obraz.style.transform = zoom.s === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;
      tlo.classList.toggle('przyblizone', zoom.s > 1);
    };
    const pokaz = () => {
      if (zZoomem) ustawZoom(1, 0, 0);
      const z = lista[biezacy];
      obraz.src = z.adres;
      obraz.alt = z.podpis || 'Zdjęcie';
      tlo.querySelector('.podglad-podpis').textContent = z.podpis || '';
      tlo.setAttribute('aria-label', z.podpis || 'Podgląd zdjęcia');
      const licznik = tlo.querySelector('.podglad-licznik');
      if (licznik) licznik.textContent = `${biezacy + 1} z ${lista.length}`;
    };
    const krok = k => { if (!wiele) return; biezacy = (biezacy + k + lista.length) % lista.length; pokaz(); };
    const powrot = zrodlo || document.activeElement;
    const naKlawisz = e => {        // window + przechwytywanie: przed obsługą okna aplikacji — Esc zamyka tylko powiększenie
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); zamknij(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopPropagation(); e.preventDefault(); krok(e.key === 'ArrowLeft' ? -1 : 1); }
    };
    function zamknij() {
      window.removeEventListener('keydown', naKlawisz, true);
      if (zDialogiem && tlo.open) tlo.close();
      tlo.remove();
      if (powrot && document.contains(powrot) && powrot.focus) powrot.focus({ preventScroll: true });
    }
    tlo._zamknij = zamknij;
    tlo.addEventListener('cancel', e => { e.preventDefault(); zamknij(); });
    let przesuniete = false;
    tlo.addEventListener('click', e => {
      if (przesuniete) { przesuniete = false; return; }
      const s = e.target.closest('.podglad-strzalka');
      if (s) { krok(Number(s.dataset.krok)); return; }
      if (e.target === tlo || e.target.closest('#podglad-zamknij') || (e.target === obraz && !zZoomem)
          || e.target.classList.contains('podglad-ramka')) zamknij();
    });
    if (zZoomem) {
      const ramka = tlo.querySelector('.podglad-ramka');
      const odl = () => { const [a, b] = [...zoom.palce.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
      ramka.addEventListener('wheel', e => {
        e.preventDefault();
        ustawZoom(zoom.s * Math.exp(-e.deltaY * 0.0015), zoom.x, zoom.y);
      }, { passive: false });
      obraz.addEventListener('dblclick', e => { e.preventDefault(); ustawZoom(zoom.s > 1 ? 1 : 2.5, 0, 0); });
      obraz.addEventListener('pointerdown', e => {
        zoom.palce.set(e.pointerId, [e.clientX, e.clientY]);
        if (obraz.setPointerCapture) try { obraz.setPointerCapture(e.pointerId); } catch (er) { /* bez przechwycenia */ }
        if (zoom.palce.size === 2) { zoom.start = { d: odl(), s: zoom.s }; zoom.gest = true; }
        if (zoom.s > 1) zoom.gest = true;
      });
      obraz.addEventListener('pointermove', e => {
        const byl = zoom.palce.get(e.pointerId);
        if (!byl) return;
        zoom.palce.set(e.pointerId, [e.clientX, e.clientY]);
        if (zoom.palce.size === 2 && zoom.start) ustawZoom(zoom.start.s * odl() / zoom.start.d, zoom.x, zoom.y);
        else if (zoom.palce.size === 1 && zoom.s > 1) ustawZoom(zoom.s, zoom.x + e.clientX - byl[0], zoom.y + e.clientY - byl[1]);
      });
      const pusc = e => { zoom.palce.delete(e.pointerId); if (zoom.palce.size < 2) zoom.start = null; };
      obraz.addEventListener('pointerup', pusc);
      obraz.addEventListener('pointercancel', pusc);
    }
    let dotyk = null;
    tlo.addEventListener('pointerdown', e => { dotyk = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
    tlo.addEventListener('pointerup', e => {
      // Przybliżone zdjęcie albo gest dwoma palcami — to przesuwanie, nie „następne zdjęcie”.
      if (zZoomem && (zoom.gest || zoom.s > 1)) { if (!zoom.palce.size) zoom.gest = false; dotyk = null; return; }
      if (!dotyk) return;
      const dx = e.clientX - dotyk[0], dy = e.clientY - dotyk[1];
      dotyk = null;
      if (wiele && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { przesuniete = true; krok(dx < 0 ? 1 : -1); }
    });
    window.addEventListener('keydown', naKlawisz, true);
    pokaz();
    document.body.appendChild(tlo);
    if (zDialogiem) tlo.showModal();
    else tlo.style.setProperty('z-index', '2147483642', 'important');
    tlo.querySelector('#podglad-zamknij').focus();
    return zamknij;
  };

  // ------------------------------------------------------------ powiadomienia

  /* Przypomnienia działają przy otwartej aplikacji (także w tle karty). Android Chrome nie
     pozwala na `new Notification` na stronie — tylko przez service workera, stąd dwie drogi.
     o.adres (np. '#zlecenia') — ekran, który otworzy dotknięcie, tak samo jak push z huba (sw.js → 'otworz'). */
  Lider.powiadom = async (tytul, tresc, opcje) => {
    const o = opcje || {};
    // Dźwięk ze wspólnego zestawu GK (gk-dzwieki.js): o.dzwiek = 'info' (domyślnie) albo 'pilne' (alert jakości) —
    // wcześniej Lider tylko wibrował, a Panel grał osobny trzeci sygnał. GKDzwieki sam dokłada swoją wibrację.
    const gd = window.GKDzwieki;
    if (gd && o.dzwiek !== false) gd.zagraj(o.dzwiek || 'info');
    else try { if (navigator.vibrate) navigator.vibrate(o.wibracja || [200, 100, 200]); } catch (e) { /* bez wibracji */ }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible' && !o.zawsze) return;       // na ekranie i tak widać
    const op = { body: tresc, tag: o.tag, icon: 'ikona-192.png', renotify: !!o.tag, data: { adres: o.adres || '' } };
    try {
      const rej = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (rej) { await rej.showNotification(tytul, op); return; }
    } catch (e) { /* niżej */ }
    try {
      const n = new Notification(tytul, op);
      n.onclick = () => { window.focus(); otworzZAdresu(o.adres); n.close(); };
    } catch (e) { /* przeglądarka nie pozwala */ }
  };

  /* Dotknięte powiadomienie otwiera swój ekran — jak w UR, KJ i Panelu (przegląd 2026-10-07; wcześniej Lider tylko
     wracał na wierzch). sw.js (wspólny hala-push-sw.js) wysyła otwartemu oknu {typ:'otworz', adres}, a gdy okna nie ma,
     otwiera ./#adres — ten adres czyta start (niżej) i zaraz go czyści, żeby odświeżenie strony nie wracało na ten ekran. */
  function otworzZAdresu(adres) {
    const ekran = W.ekranZAdresu(adres, Object.keys(Lider.ekrany).filter(Lider.ekranDostepny));
    // 17.12: powiadomienie „Auto czeka na załadunek” — „#spedycja/<data>/<nr>” otwiera Spedycję z rozwiniętą trasą.
    const cel = ekran === 'spedycja' ? W.celSpedycji(adres) : null;
    if (cel && Lider.otworzSpedycje) Lider.otworzSpedycje(cel);
    else if (ekran) Lider.pokazEkran(ekran);
  }
  /* Powłoka GK Produkcja (powloka.js → otworzWModule) otwiera tym ekran z kotwicy, gdy Produkcja już wystartowała — kotwicę ramki Lider
     czyta tylko przy starcie (audyt po aktualizacji 2, 18.12: powiadomienie przy otwartej Produkcji zostawiało ekran Zmiana). */
  Lider.otworzZAdresu = adres => { if (hala.zalogowany()) otworzZAdresu(adres); };
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data && ev.data.typ === 'otworz') { window.focus(); otworzZAdresu(ev.data.adres); }
  });

  Lider.poprosOPowiadomienia = () => {
    try {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } catch (e) { /* starsza przeglądarka */ }
  };

  // ------------------------------------------------------------ linia i zmiana

  Lider.linia = () => Lider.stan.linia;

  function ustalLinie() {
    const p = hala.pracownik;
    Lider.stan.linia = W.liniaStartowa(hala.slowniki, p, p && pamiec.czytaj('linia.' + p.id));
  }

  Lider.ustawLinie = linia => {
    Lider.stan.linia = linia;
    if (hala.pracownik) pamiec.zapisz('linia.' + hala.pracownik.id, linia);
    Lider.narysuj();
  };

  /* Bieżąca zmiana na mojej linii: { linia, zmiana, klucz, zl, lista }. zmiana = null poza godzinami zmian.
     zmianaInna / liniaInna — kontekst ustalony wcześniej (formularz zapamiętał go przy otwarciu, etap 1).
     D67: lista = checklista tej zmiany złożona ze zleceń działu Lider (Hala.checklistaZmiany) — ten sam kształt co dawna
     migawka w zmianie na linii ({ dane: { pozycje, wykonane, pominiete } } + mapa id → zlecenie i pozycja). */
  Lider.kontekst = (zmianaInna, liniaInna) => {
    const zmiana = zmianaInna || hala.zmianaTeraz();
    const linia = liniaInna || Lider.stan.linia;
    // Magazyn (2026-11-26): ma Zmianę bez linii i bez obiektu „zmiana na linii” (nie ma otwarcia ani raportu) — klucz tylko do pamięci
    // przypomnień i przyjęcia, zl zawsze puste (inaczej raport lidera linii wyglądałby jak raport Magazynu).
    const mag = Lider.magazyn();
    const klucz = zmiana && (mag || linia) ? W.kluczZmiany(mag ? W.LINIA_AWARII_MAGAZYNU : linia, zmiana) : null;
    // Mistrz (rola mistrz, jak W.dzialZlecen) ma WŁASNĄ checklistę — zlecenia działu „mistrz”, całego zakładu albo jego
    // linii (bez zawężenia do wybranej linii, bo pracuje na całej hali). Lider i reszta — dział „produkcja” na swojej linii.
    const lista = W.listaChecklisty(hala.obiekty('zlecenie'), hala.pracownik, linia, hala.slowniki, zmiana);
    return { linia: mag ? null : linia, zmiana, klucz, zl: klucz && !mag ? hala.obiekt('zmiana_linii', klucz) : null, lista };
  };

  function wyborLinii() {
    if (!W.wieleLinii(hala.slowniki)) return;      // jedna linia (D51) — nie ma czego wybierać
    // Mistrz z liniami z Panelu → Administracja widzi tylko je (D34, 2026-10-07); lider — wszystkie, obce jako przesunięcie.
    const linie = W.linieDoWyboru(hala.slowniki, hala.pracownik);
    Lider.okno({
      tytul: 'Na której linii pracujesz?',
      html: `<div class="lista-wyboru">${linie.map(l => `<button type="button" data-linia="${esc(l.kod)}"
          class="${l.kod === Lider.stan.linia ? 'wybrany' : ''}"><b>${esc(l.kod)}</b> ${esc(l.nazwa)}${l.moja ? '' : ' <span class="slaby">(przesunięcie)</span>'}</button>`).join('')}</div>`,
      poOtwarciu: el => el.querySelectorAll('[data-linia]').forEach(b =>
        b.addEventListener('click', () => { Lider.ustawLinie(b.dataset.linia); Lider.zamknijOkno(); })),
    });
  }

  // ------------------------------------------------------------ logowanie

  function pokazSesje() {
    const z = hala.zalogowany();
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    if (!z) {
      // 2026-11-23: nazwa programu jest STAŁA („GK Produkcja”) — ekran logowania i karta zostają ze statycznego HTML i manifestu
      // (dawny klucz hala.lider.nazwa z nazwą „GK Magazyn” przestał być czytany i zapisywany; stare wpisy nic nie psują).
      $('blokada').hidden = true;
      if (Lider.oknoOtwarte()) { $('okno').hidden = true; document.body.classList.remove('z-oknem'); }
      rysujCzekajace();
      // Fokus tylko z myszą (czytnik kart przy komputerze) — na telefonie wyskoczyłaby klawiatura na pół ekranu.
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) setTimeout(() => $('identyfikator').focus(), 0);
    } else {
      ustalLinie();
      zastosujProfil();
      Lider.narysuj();
      przywrocOkno();
      wrocDoSzkicuZdjec();
    }
    rysujPasek();
  }

  /* D92: profil zalogowanej osoby — Magazyn nie ma w menu Zmiany, Jakości ani Awarii (ani Raportu zmiany w „Więcej”), nie wybiera
     linii i startuje na Zleceniach. Inne role — menu jak dotąd. Wołane po każdym zalogowaniu (wspólny telefon). */
  function zastosujProfil() {
    const ukryte = W.ukryteEkrany(hala.pracownik);
    for (const b of document.querySelectorAll('.dolny [data-ekran]')) {
      b.hidden = ukryte.includes(b.dataset.ekran) || (b.dataset.ekran === 'spedycja' && !W.spedycjaNaPasku(hala.pracownik));
    }
    document.body.classList.toggle('profil-magazyn', Lider.magazyn());
    if (ukryte.includes(Lider.stan.ekran)) Lider.pokazEkran(W.ekranStartowy(hala.pracownik), { bezHistorii: true });
  }

  /* Telefon bywa wspólny: zapisy osoby czekają, aż zaloguje się ona sama (hala.js). `moje` liczy
     hala.js dla ostatnio zalogowanej osoby — reszta należy do kogoś jeszcze wcześniej.            */
  function rysujCzekajace() {
    const { oczekuje, moje } = Lider.stan.kolejka;
    const kto = hala.pracownik && hala.pracownik.nazwa;
    const inne = oczekuje - (moje || 0);
    // Tekst w widok.js (W.opisCzekajacych) — wcześniej „2 zapisy czekają na Jan Kowalski … po jej zalogowaniu”.
    const tekst = W.opisCzekajacych(moje, inne, kto);
    $('czeka-na').hidden = !tekst;
    $('czeka-na').textContent = tekst;
  }

  async function zaloguj(dane) {
    const blad = $('blad-logowania');
    blad.hidden = true;
    const przyciski = $('formularz-logowania').querySelectorAll('button');
    przyciski.forEach(b => { b.disabled = true; });
    Lider.poprosOPowiadomienia();         // gest użytkownika — jedyna chwila, gdy przeglądarka pozwala zapytać
    try {
      await HalaKonto.zaloguj(hala, dane, { komunikat: Lider.komunikat });
      $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez();
      pokazSesje();
    } catch (e) {
      // Sekret przyjęty, potknęło się dopiero wczytywanie stanu — sesja jest, resztę dociągnie synchronizacja.
      if (hala.zalogowany()) { $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez(); pokazSesje(); return; }
      blad.textContent = e && (e.ustawione || (e.kod === 403 && e.powod)) ? e.message : Lider.poLudzku(e);
      blad.hidden = false;
      $('pin').value = '';
      if (e && e.powod === 'wymagane_haslo') poleSekretu.haslo();     // wpisany dawny PIN — „Logowanie PIN-em wyłączone”
      $('pin').focus();
    } finally {
      przyciski.forEach(b => { b.disabled = false; });
    }
  }

  /* Identyfikator (albo karta) + hasło (D24, D43). Od 2026-11-26 (właściciel: „całkowicie usunąć PIN z logowania”) bez
     PIN-u, bez klawiatury cyfr dla rękawic i bez przełącznika „abc/123” — zwykłe pole hasła z pełną klawiaturą telefonu.
     Enter z czytnika w polu identyfikatora przenosi do pola hasła, zamiast wysyłać pusty sekret (konto.js → poleLogowania). */
  const poleSekretu = HalaKonto.poleLogowania({ hala, ident: $('identyfikator'), sekret: $('pin'), etykieta: $('pin-etykieta') });
  $('formularz-logowania').addEventListener('submit', ev => {
    ev.preventDefault();
    const ident = $('identyfikator').value.trim();
    const pin = $('pin').value.trim();
    if (ident && !pin) { $('pin').focus(); return; }
    if (!ident) {          // STYL-GK §2: to samo zdanie co w hubie i w GK Trasy / GK Flota
      $('blad-logowania').textContent = 'Wpisz imię i nazwisko oraz hasło.'; $('blad-logowania').hidden = false;
      $('identyfikator').focus(); return;
    }
    zaloguj({ identyfikator: ident, pin });
  });
  // 21.12 (właściciel): logowanie tylko imieniem i nazwiskiem i hasłem — bez przycisku skanu karty (czytnik kart dalej „pisze” w pole).

  // ------------------------------------------------------------ menu

  /* „Personalizacja” w nagłówku (decyzja właściciela 10.12, wieczór; do 10.12 „Konto”): wspólne okno z ../wspolne/konto.js — motyw firmowy,
     tryb i wielkość tekstu zapisane na koncie (jak w Panelu; motyw.js z data-personalizacja="lider"). Konto (Zmień hasło, Wyloguj, zapisy
     czekające) i „Mój zespół” — Więcej → Ustawienia; powiadomienia i dźwięki — okno dzwonka (HalaNaglowek.zamontuj → powiadomienia),
     „Czeka na wysłanie” — żółty pasek pod nagłówkiem, Instrukcja, Wyloguj i wersja — dół menu (komputer); Kody QR i Instrukcja — dół „Więcej”. */
  HalaKonto.przyciskPersonalizacji($('menu'), hala, { aplikacja: 'lider', komunikat: Lider.komunikat, wyloguj });
  HalaKonto.pilnujWygladu(hala);
  HalaKonto.pasekCzeka(hala, { komunikat: Lider.komunikat });       // 14.12: bez „Nie wysłane: N”
  HalaKonto.stopkaMenu(hala, { aplikacja: 'lider', instrukcja: 'instrukcja.html', wyloguj });
  // Jedno wylogowanie dla okna menu i dla stopki menu na komputerze (jak „Wyloguj” w GK Trasy).
  async function wyloguj() {
    const k = Lider.stan.kolejka;
    if (k.moje && !(await Lider.potwierdz('Wylogować?', `Czeka na wysłanie: ${k.moje}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    Lider.zamknijOkno();
    await hala.wyloguj();
    /* Następna osoba na wspólnym telefonie zaczyna od ekranu startowego, nie od Ustawień, z których zwykle się wylogowuje
       (recenzja 11.12, B2). Bez zalogowania pokazEkran tylko zapamiętuje ekran i podświetla menu — rysuje się po zalogowaniu. */
    Lider.pokazEkran(W.ekranStartowy(null), { bezHistorii: true });
    try { history.replaceState({ lider: Lider.stan.ekran }, ''); } catch (e) { /* bez historii */ }
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);
  // Przegląd 2026-12-05 (P2a): całe pole „linia / zmiana” w nagłówku otwiera wybór linii, nie tylko napis linii
  // (pole dotyku jak przycisk, min. 52 px). Kliknięcie przycisku bąbelkuje tutaj — jedno wywołanie, bez podwójnego okna.
  document.querySelector('.naglowek-kontekst').addEventListener('click', () => {
    const przycisk = $('wybor-linii');
    if (!przycisk.hidden && !przycisk.classList.contains('jedna')) wyborLinii();
  });

  // ------------------------------------------------------------ odrzucone i konflikty

  // Słowa Lidera, a dla pozostałych typów opis z kontraktu (W.nazwaTypu) — bez surowego kodu typu na ekranie.
  Lider.nazwaTypu = typ => W.nazwaTypu(typ, hala.kontrakt);

  /* Przegląd 2026-12-05 (P4a): „Nie wysłane” to ekran (w „Więcej”) jak w GK Utrzymanie Ruchu i GK Kontrola Jakości
     (wspolne/rdzen.js → ekranOdrzucone): karta z powodem, „Co było w zapisie”, „Spróbuj ponownie”, „Usuń z listy” z pytaniem,
     a gdy pusto — „Wszystko wysłane”. „Konflikty (od uruchomienia)” tylko, gdy są. Wcześniej okno z dwoma „Brak.”.
     Lista czyta IndexedDB — rysuje się przy wejściu i po zmianie kolejki/konfliktu (wersja), nie przy każdym przerysowaniu
     (Lider przerysowuje ekran na każde zdarzenie — lista migałaby). */
  let wersjaOdrzuconych = 0;
  function odswiezOdrzucone() {
    wersjaOdrzuconych++;
    if (Lider.stan.ekran === 'odrzucone') Lider.narysuj();
  }
  function pokazOdrzucone() {
    // Otwarte okno zamyka się tak jak dawniej, gdy „Nie wysłane” zastępowało jego treść (inaczej ekran zmieniłby się pod nim).
    if (Lider.oknoOtwarte()) Lider.zamknijOkno();
    wersjaOdrzuconych++;
    if (Lider.stan.ekran === 'odrzucone') Lider.narysuj(); else Lider.pokazEkran('odrzucone');
  }
  Lider.ekrany.odrzucone = {
    rysuj(el) {
      const wersja = String(wersjaOdrzuconych);
      if (el.dataset.wersja === wersja) return;
      el.dataset.wersja = wersja;
      (async () => {
        const lista = await hala.odrzucone();
        const zdjecia = await hala.odrzuconePliki();
        if (el.dataset.wersja !== wersja) return;      // w międzyczasie zaczęło się nowsze rysowanie
        const konf = Lider.stan.konflikty;
        el.innerHTML = `${Lider.powrotDoWiecej()}<h1>Nie wysłane</h1>
        <div class="lista">${(lista.map(o => `
          <article class="karta">
            <div><b>${esc(Lider.nazwaTypu(o.zd.typ))}</b> <span class="slaby">${esc(W.dataKrotka(o.zd.czas))} ${esc(W.godzina(o.zd.czas))}</span></div>
            <p class="blad">${esc(o.powod)}</p>
            <details><summary>Co było w zapisie</summary><pre>${esc(JSON.stringify(o.zd.dane, null, 1))}</pre></details>
            ${HalaKolejkaUI.przyciskPonow(o.id)} <button type="button" data-usun-odrzucone="${esc(o.id)}">Usuń z listy</button>
          </article>`).join('') + HalaKolejkaUI.zdjeciaHtml(zdjecia)) || (p => `<p class="${p.klasa}">${esc(p.tekst)}</p>`)(Hala.pusteNieWyslane(Lider.stan.kolejka))}</div>
        ${konf.length ? `<h2>Konflikty (od uruchomienia)</h2>
          <p class="slaby">Serwer zapisał zdarzenie, ale stan się nie zmienił — ktoś inny zdążył wcześniej.</p>
          <ul class="lista-prosta">${konf.map(k => `<li><b>${esc(Lider.nazwaTypu(k.typ))}</b> ${esc(W.godzina(k.czas))}<div>${esc(k.uwaga)}</div></li>`).join('')}</ul>` : ''}`;
      })().catch(err => { console.error(err); el.innerHTML = `<p class="blad">Błąd ekranu: ${esc(err.message)}</p>`; });
    },
  };
  // Po wyjściu z ekranu następne wejście (także Wstecz) czyta listę od nowa.
  Lider.poRysowaniu.push(() => { if (Lider.stan.ekran !== 'odrzucone') delete $('ekran-odrzucone').dataset.wersja; });
  HalaKolejkaUI.podlacz($('ekran-odrzucone'), hala, { odswiez: odswiezOdrzucone, komunikat: (t, r) => Lider.komunikat(t, r === 'ok' ? 'ok' : 'blad') });
  $('ekran-odrzucone').addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('[data-usun-odrzucone]');
    if (!b) return;
    if (!(await Lider.potwierdz('Usunąć z listy?', 'Ten zapis nie trafił na serwer. Po usunięciu trzeba go wprowadzić jeszcze raz.', 'Usuń'))) return;
    await hala.usunOdrzucone(b.dataset.usunOdrzucone);
    odswiezOdrzucone();
  });

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  function rysujPasek() {
    const p = hala.polaczenie, k = Lider.stan.kolejka, pasek = $('pasek');
    if (!hala.zalogowany()) {
      pasek.className = 'hala-polaczenie ok';
      pasek.textContent = '';
      rysujCzekajace();
      return;
    }
    const laska = Date.now() - START < LASKA_MS && p.online && !p.blad;
    // D64: wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia). Wysyłamy tylko zapisy zalogowanej osoby (moje).
    const w = Hala.pasekPolaczenia({ zalogowany: true, polaczenie: p, kolejka: k, laska, komputer: !matchMedia('(max-width: 820px)').matches,
                                     bezKolejki: !!document.getElementById('hala-czeka') });   // liczba jest w żółtym pasku (raz)
    pasek.className = 'hala-polaczenie ' + w.klasa;
    pasek.textContent = w.tekst;
  }
  // 14.12 (właściciel): pasek nie prowadzi do „Nie wysłane” — odrzuconych zapisów nie pokazujemy.

  // ------------------------------------------------------------ rysowanie

  function rysujNaglowek() {
    const linia = Lider.stan.linia;
    // Jedna linia w zakładzie (D51): sama nazwa, bez szewronu i bez okna wyboru z jedną pozycją.
    const wiele = W.wieleLinii(hala.slowniki);
    $('wybor-linii').hidden = Lider.magazyn();         // D92: Magazyn pracuje bez linii
    $('wybor-linii').classList.toggle('jedna', !wiele);
    $('wybor-linii').tabIndex = wiele ? 0 : -1;
    // K-H9 (wybór właściciela 2026-12-07): w nagłówku sam kod linii („L1”) — pełną nazwę mówi czytnik ekranu, dymek i okno wyboru linii.
    $('wybor-linii').setAttribute('aria-label', wiele ? 'Zmień linię — teraz ' + W.nazwaLinii(hala.slowniki, linia) : 'Linia: ' + W.nazwaLinii(hala.slowniki, linia));
    $('wybor-linii').title = wiele ? W.nazwaLinii(hala.slowniki, linia) : '';
    $('wybor-linii').innerHTML = wiele
      ? `<b>${esc(linia || '—')}</b>${Lider.ik('szewron-dol', 14)}`
      : `<span>${esc(W.nazwaLinii(hala.slowniki, linia))}</span>`;
    const z = hala.zmianaTeraz();
    // B4 (decyzja właściciela 8.12): godziny pełne „14:00–22:00” jak w UR, KJ, Panelu i Magazynie (dawniej przy linii krótko „14–22”);
    // na 320 px z kodem linii i szewronem mieści się w jednym wierszu (test UkladTelefonu20261206.test_naglowek_godziny_pelne_320).
    const godziny = z ? `${W.godzina(z.od)}–${W.godzina(z.do)}` : '';
    $('opis-zmiany').innerHTML = z
      ? `<b>${esc(z.nazwa)}</b> <span>${esc(godziny)}</span>` : '<span>Poza zmianą</span>';
    const p = hala.pracownik;
    // Przycisk w nagłówku to „Personalizacja” (od 11.12; wcześniej ikona osoby „Konto”) — bez „Anna N.” obok, jak w UR, KJ i Panelu.
    $('menu-kto').textContent = p ? p.nazwa : '';   // nagłówek menu na komputerze, jak w GK Trasy
    // 2026-11-23: pod imieniem NAZWA ROLI (Mistrz Produkcji GK, Lider Produkcji GK, Lider Produkcji SP, Kierownik zakładu, Menedżer, Kierownik zakładu/Pracownik Magazynu…),
    // pod nią stała nazwa programu „GK Produkcja” (index.html) — bez wariantów „GK Mistrz”, „GK Magazyn”, „GK Lider Produkcji SP”.
    $('menu-rola').textContent = p ? Hala.nazwaRoliMenu(p, hala.kontrakt, 'lider') : '';
  }

  function rysujWezwania() {
    const lista = [];
    // Magazyn (2026-11-26) potwierdza naprawę swojego wózka jak lider maszynę (wezwania filtruje awarie.js do jego zgłoszeń).
    for (const fn of Lider.wezwania) { try { lista.push(...(fn() || [])); } catch (e) { console.error(e); } }
    const el = $('wezwania');
    el.innerHTML = lista.map((w, i) => `<button type="button" class="wezwanie ${esc(w.klasa || '')}" data-i="${i}">${w.html}</button>`).join('');
    el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => lista[+b.dataset.i].akcja()));
  }

  let zaplanowane = false;
  // Etap 3: osłona „palec na ekranie” (wspolne/palec.js, wzór: UR) — przerysowanie spod palca podmieniało przycisk i połykało dotknięcie w rękawicy.
  const palec = window.HalaPalec.zainstaluj(() => Lider.narysuj());
  Lider.narysuj = () => {
    if (palec.zajety()) return;
    // Strumień potrafi przynieść kilkadziesiąt zdarzeń naraz (np. po powrocie sieci) — rysujemy raz na klatkę.
    if (zaplanowane) return;
    zaplanowane = true;
    requestAnimationFrame(() => {
      zaplanowane = false;
      if (!hala.zalogowany()) return;
      // Admin w Panelu mógł zawęzić linie mistrza w trakcie pracy — linia spoza nich przestaje być wybrana.
      if (!Lider.stan.linia || !W.liniaWidoczna(hala.slowniki, hala.pracownik, Lider.stan.linia)) ustalLinie();
      rysujNaglowek();
      rysujWezwania();
      for (const [nazwa, e] of Object.entries(Lider.ekrany)) {
        const el = $('ekran-' + nazwa);
        el.hidden = nazwa !== Lider.stan.ekran;
        if (!el.hidden) { try { e.rysuj(el); } catch (err) { console.error(err); el.innerHTML = `<p class="blad">Błąd ekranu: ${esc(err.message)}</p>`; } }
      }
      for (const fn of Lider.poRysowaniu) { try { fn(); } catch (e) { console.error(e); } }
    });
  };

  /* Przycisk Wstecz telefonu (etap 3): każde przejście na inny ekran dopisuje wpis do historii przeglądarki, a „wstecz” wraca
     do poprzedniego ekranu (albo zamyka otwarte okno), zamiast wyrzucać z aplikacji — wcześniej lider dotykał Wstecz w połowie
     obchodu i lądował na ekranie głównym telefonu, z niedokończonym formularzem. Wpisy trzymają tylko nazwę ekranu. */
  const wHistorii = nazwa => { try { history.pushState({ lider: nazwa }, ''); } catch (e) { /* bez historii — Wstecz wychodzi jak dotąd */ } };
  Lider.pokazEkran = (nazwa, opcje) => {
    if (hala.zalogowany() && !Lider.ekranDostepny(nazwa)) nazwa = W.ekranStartowy(hala.pracownik);   // D92: ekran spoza profilu
    if (nazwa !== Lider.stan.ekran && !(opcje && opcje.bezHistorii)) wHistorii(nazwa);
    Lider.stan.ekran = nazwa;
    // Ekrany schowane w „Więcej” (D74) podświetlają w menu „Więcej”.
    const wMenu = nazwa === 'spedycja' && W.spedycjaNaPasku(hala.pracownik) ? 'spedycja'
      : ['koniec', 'moje', 'rcp', 'spedycja', 'konto', 'odrzucone', 'ustawienia'].includes(nazwa) ? 'wiecej' : nazwa;      // 19.12: KPI (wyniki) na pasku
    for (const b of document.querySelectorAll('.dolny [data-ekran]')) {
      if (b.dataset.ekran === wMenu) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    Lider.narysuj();
  };
  for (const b of document.querySelectorAll('.dolny [data-ekran]')) b.addEventListener('click', () => Lider.pokazEkran(b.dataset.ekran));
  /* Link powrotu „Więcej” (z szewronem) nad tytułem własnych podekranów „Więcej” (Raport zmiany, RCP) — jak a.wstecz w UR i KJ (przegląd graficzny 2026-12-06, U7).
     Lider nie chodzi po adresach (#ekran), więc dotknięcie obsługujemy tutaj, raz dla wszystkich ekranów. */
  Lider.powrotDoWiecej = () => `<a class="wstecz" href="#wiecej">${Lider.ik('szewron-lewo', 18)}Więcej</a>`;
  document.querySelector('.ekrany').addEventListener('click', ev => {
    const a = ev.target.closest('a.wstecz[href="#wiecej"]');
    if (a) { ev.preventDefault(); Lider.pokazEkran('wiecej'); }
    // 22.12: z ekranu „Moje konto” powrót do Ustawień (link „Ustawienia” (powrót)).
    if (ev.target.closest('a.wstecz[href="#ustawienia"]')) { ev.preventDefault(); Lider.pokazEkran('ustawienia'); }
    // Kafelek „Moje zadania w terminie” na ekranie Zmiana (wyniki.js → kafelekMoich) prowadzi do Moich wyników.
    if (ev.target.closest('a[data-moje-wyniki]')) { ev.preventDefault(); Lider.pokazEkran('wyniki'); }
  });
  const EKRAN_STARTOWY = Lider.stan.ekran;
  window.addEventListener('popstate', ev => {
    // Otwarte okno (formularz, pytanie) zamyka się Wstecz-em i zostajemy na tym samym ekranie.
    if (Lider.oknoOtwarte()) { Lider.zamknijOkno(); wHistorii(Lider.stan.ekran); return; }
    const cel = ev.state && ev.state.lider && Lider.ekrany[ev.state.lider] ? ev.state.lider : EKRAN_STARTOWY;
    if (cel !== Lider.stan.ekran) Lider.pokazEkran(cel, { bezHistorii: true });
  });

  /* Zlecenia od kierownika: wspólny ekran z wspolne/zlecenia.js. Lider — dział „produkcja”, tylko jego linia;
     mistrz (przełożony liderów, D34) — dział „mistrz”, jego linie (bez zaznaczonych — wszystkie): to dwa stanowiska
     z osobnymi zadaniami. */
  Lider.dzialZlecen = () => W.dzialZlecen(hala.pracownik, Lider.stan.linia, hala.slowniki);
  /* D67: pozycja checklisty z czynnością (obsada, próba, audyt BHP, przekazanie) otwiera w karcie zlecenia ten sam formularz
     co na ekranie Zmiana — po wysłaniu formularz odhacza pozycję (L.odhacz). */
  Lider.czynnoscPozycji = {
    nazwy: { obsada: 'Wpisz obsadę', proba: 'Wypełnij próbę', bhp: 'Zrób audyt BHP', przekazanie: 'Napisz notatkę dla następnej zmiany' },   // te same czasowniki co w oknie pozycji na ekranie Zmiana (zmiana.js)
    wykonaj: (z, q) => Lider.wykonajPozycje(`${z.id}|${q.id}`),
  };
  /* „Przyjmuję zlecenia” (ekran Zmiana) to jedyna droga przejęcia checklisty: pozycji checklisty bieżącej zmiany nie otwieramy w karcie
     zlecenia, dopóki nie zostanie przyjęta (tylko interfejs). Karta checklisty nie ma „Przyjmuję” — przyciski zależą od pozycji (zlecenia.js). */
  /* Opcje przyjęcia dla bieżącej zmiany (W.przyjecieChecklisty): powody odrzuceń z huba, zdjęta blokada, dotknięcia. */
  Lider.opcjePrzyjecia = klucz => {
    const p = Lider.stan.przyjecie;
    return { odrzucone: p.odrzucone, bezPrzyjecia: !!(klucz && p.bez[klucz]), dotkniecia: (klucz && p.dotkniecia[klucz]) || 0 };
  };
  Lider.przyjecieTeraz = () => {
    const k = Lider.kontekst();
    return W.przyjecieChecklisty(k.lista, hala.pracownik, hala.pracownicy, Lider.opcjePrzyjecia(k.klucz));
  };
  /* Dotknięcie zablokowanej pozycji (ekran Zmiana albo karta zlecenia): tekst komunikatu albo null. Drugie dotknięcie (albo
     odrzucenie z huba) pokazuje „Pracuję bez przyjęcia”. Powód z huba pokazujemy zamiast ogólnego zdania. */
  Lider.blokadaPrzyjecia = () => {
    const k = Lider.kontekst();
    const pr = W.przyjecieChecklisty(k.lista, hala.pracownik, hala.pracownicy, Lider.opcjePrzyjecia(k.klucz));
    if (!pr.zablokowane) return null;
    if (k.klucz) { Lider.stan.przyjecie.dotkniecia[k.klucz] = (Lider.stan.przyjecie.dotkniecia[k.klucz] || 0) + 1; Lider.narysuj(); }
    const drugi = (Lider.stan.przyjecie.dotkniecia[k.klucz] || 0) >= 2 ? '. Jeśli to nie działa: „Pracuję bez przyjęcia” na Pulpicie' : '';
    return (pr.odrzucone ? `Serwer nie przyjął zadań: ${pr.odrzucone}. Dotknij „Przyjmuję zadania” jeszcze raz` : W.NAJPIERW_PRZYJMIJ) + drugi;
  };
  Lider.pracujBezPrzyjecia = () => {
    const k = Lider.kontekst();
    if (!k.klucz) return;
    Lider.stan.przyjecie.bez[k.klucz] = true;
    Lider.narysuj();
  };
  Lider.najpierwPrzyjmij = z => {
    const lista = Lider.kontekst().lista;
    return z && lista.zlecenia.some(x => x.id === z.id) ? Lider.blokadaPrzyjecia() : null;
  };
  /* Magazyn: „Przyjmuję zlecenia” jest na ekranie Zmiana (jak u lidera) i dodatkowo na karcie checklisty w Zleceniach (jak „Przyjmuję” zwykłego zlecenia; to samo
     zdarzenie zlecenie.przyjete). Tylko dla nieprzyjętej checklisty działu magazyn bez cudzego wykonawcy; nie blokuje odhaczania (Magazyn pracuje jak dotąd). */
  Lider.przyjmijChecklisteMagazynu = z => {
    if (!Lider.magazyn()) return false;
    const o = hala.obiekt('zlecenie', z.id), d = (o && o.dane) || {};
    return !!o && d.dzial === 'magazyn' && !d.przyjal && !(d.wykonawca && d.wykonawca !== (hala.pracownik || {}).id);
  };
  // 17.12: „Otwórz Spedycję” przy zadaniu „Załaduj auto” — tylko dla ról, które widzą Spedycję (serwer i tak odpowie innym 403).
  Lider.otworzSpedycjeZadania = () => (W.mozeSpedycje(hala.pracownik) && Lider.otworzSpedycje ? Lider.otworzSpedycje : null);
  Lider.opcjeZlecen = () => Object.assign({ komunikat: t => Lider.komunikat(t, 'ok'), czynnosc: Lider.czynnoscPozycji, najpierwPrzyjmij: Lider.najpierwPrzyjmij, przyjmijChecklisty: Lider.przyjmijChecklisteMagazynu,
                                            otworzSpedycje: Lider.otworzSpedycjeZadania() }, Lider.dzialZlecen());
  Lider.ekrany.zlecenia = { rysuj: el => HalaZlecenia.rysuj(el, hala, Lider.opcjeZlecen()) };
  /* D74 „Więcej” — jak w UR i KJ: rzadziej używane rzeczy Lidera, na końcu „Ustawienia” (od 11.12: Moje konto, Mój zespół, skrót do Panelu),
     pod nimi Kody QR aplikacji, Instrukcja i wersja. */
  /* K-H10 (wybór właściciela 2026-12-07): wszystkie pozycje z jednakową ramką („Raport zmiany” nie jest już wypełniony jak przycisk
     główny) i małą ikoną z lewej — te same ikony dla tych samych pozycji co w GK Utrzymanie Ruchu i GK Kontrola Jakości
     (Moje zgłoszenia, Moje wyniki, Nie wysłane, Ustawienia). Ikona wg pozycji (data-a). */
  const IKONY_WIECEJ = { kpi: 'licznik', koniec: 'raporty', rcp: 'konta', spedycja: 'ciezarowka', moje: 'awaria', wyniki: 'trend', niewyslane: 'poczta', ustawienia: 'ustawienia' };
  Lider.ekrany.wiecej = {
    rysuj(el) {
      const mag = Lider.magazyn();       // D92: Magazyn — bez linii i bez Raportu zmiany
      el.innerHTML = `<h1>Więcej</h1>
        <nav class="menu-wiecej">
          <button type="button" class="tylko-telefon" data-a="kpi">KPI</button>
          ${mag ? '' : '<button type="button" data-a="koniec">Raport zmiany</button>'}
          ${W.mozeRcp(hala.pracownik) ? '<button type="button" data-a="rcp">Ludzie ze zmiany (RCP)</button>' : ''}
          ${W.mozeSpedycje(hala.pracownik) && !W.spedycjaNaPasku(hala.pracownik) ? '<button type="button" data-a="spedycja">Spedycja</button>' : ''}
          <button type="button" data-a="moje">Moje zgłoszenia</button>
          <button type="button" data-a="ustawienia">Ustawienia</button>
        </nav>
        <div data-stopka></div>`;
      for (const p of el.querySelectorAll('.menu-wiecej > *')) p.insertAdjacentHTML('afterbegin', Lider.ik(IKONY_WIECEJ[p.dataset.a] || 'wiecej', 20));
      // 2026-12-10: Kody QR aplikacji, Instrukcja i wersja (dawniej w koncie) — na dole „Więcej”; od przeglądu spójności 10.12 jako zwykłe
      // pozycje listy (z własnymi ikonami — dlatego po pętli ikon), pod listą sama wersja.
      HalaKonto.stopkaWiecej(el.querySelector('[data-stopka]'), hala, { lista: el.querySelector('.menu-wiecej'), aplikacja: 'lider', instrukcja: 'instrukcja.html', kody: true });
      // 21.12 (właściciel, „wszędzie jak w Strefie”: Pulpit + 3 + Więcej): KPI zeszło z paska telefonu (`.w-wiecej`) — tutaj, na górze.
      el.querySelector('[data-a=kpi]').addEventListener('click', () => Lider.pokazEkran('wyniki'));
      const koniec = el.querySelector('[data-a=koniec]');
      if (koniec) koniec.addEventListener('click', () => Lider.pokazEkran('koniec'));
      const rcp = el.querySelector('[data-a=rcp]');
      if (rcp) rcp.addEventListener('click', () => Lider.pokazEkran('rcp'));
      const sped = el.querySelector('[data-a=spedycja]');
      if (sped) sped.addEventListener('click', () => Lider.pokazEkran('spedycja'));
      el.querySelector('[data-a=moje]').addEventListener('click', () => Lider.pokazEkran('moje'));
      el.querySelector('[data-a=ustawienia]').addEventListener('click', () => Lider.pokazEkran('ustawienia'));
    },
  };
  // Etap 6a: awarie i nieprawidłowości zgłoszone przez tę osobę, ze statusem (wspolne/dzialania.js).
  /* Przegląd graficzny 2026-12-06 (U7): Moje zgłoszenia i Moje wyniki rysuje kod wspólny — link powrotu do „Więcej” stoi nad nim,
     a kod wspólny rysuje do środka (.ekran-tresc, display: contents); link i środek zakłada się raz. */
  const zPowrotem = rysuj => el => {
    let tresc = el.querySelector(':scope > .ekran-tresc');
    if (!tresc) { el.innerHTML = `${Lider.powrotDoWiecej()}<div class="ekran-tresc"></div>`; tresc = el.lastElementChild; }
    return rysuj(tresc);
  };
  Lider.ekrany.moje = { rysuj: zPowrotem(el => HalaDzialania.mojeZgloszenia(el, hala)) };
  /* Ustawienia (decyzja właściciela 10.12, pkt 5 — jak Ustawienia w Panelu): Moje konto (kto, zapisy czekające, Zmień hasło, Wyloguj);
     Ludzie — „Mój zespół” u kierownika zakładu (D49; D76: mistrz nie ma zespołu); Zakład — skrót do Ustawień Panelu (Menedżer). */
  Lider.ekrany.ustawienia = { rysuj: zPowrotem(el => {
    const zespol = HalaZespol.rolaZespolu((hala.pracownik || {}).role, (hala.kontrakt || {}).stale);
    HalaKonto.ekranUstawien(el, hala, { aplikacja: 'lider', kody: true, komunikat: Lider.komunikat, wyloguj, lista: 'menu-wiecej',
      konto: HalaKonto.ekranKonta ? { akcja: () => Lider.pokazEkran('konto') } : null,   // 22.12: wiersz „Moje konto” ze strzałką (osobny ekran)
      grupy: [
        { tytul: 'Ludzie', pozycje: zespol ? [{ tekst: 'Mój zespół', ikona: 'konta', akcja: () => HalaZespol.otworz(hala, { komunikat: Lider.komunikat }) }] : [] },
        { tytul: 'Więcej ustawień', pozycje: Hala.skrotyDoPanelu(hala.pracownik).map(x => ({ tekst: x.tekst, ikona: 'ustawienia', adres: x.adres })) },
      ] });
  }) };
  /* Moje konto (22.12, właściciel: wiersz „Moje konto” ze strzałką wszędzie — jak Zakład i Strefa): osobny ekran z powrotem „Ustawienia” (powrót);
     z Ustawień powrót do „Więcej” jak dotąd. Przycisk Wstecz telefonu wraca tą samą drogą (historia, wHistorii). */
  Lider.ekrany.konto = { rysuj: el => {
    let tresc = el.querySelector(':scope > .ekran-tresc');
    const powrot = el.querySelector(':scope > a.wstecz');
    if (tresc && (!powrot || powrot.getAttribute('href') !== '#ustawienia')) tresc = null;
    if (!tresc) { el.innerHTML = `<a class="wstecz" href="#ustawienia">${Lider.ik('szewron-lewo', 18)}Ustawienia</a><div class="ekran-tresc"></div>`; tresc = el.lastElementChild; }
    if (!HalaKonto.ekranKonta) { Lider.pokazEkran('ustawienia'); return; }
    HalaKonto.ekranKonta(tresc, hala, { aplikacja: 'lider', komunikat: Lider.komunikat, wyloguj });
  } };
  // D98: terminowość i liczba zleceń tej osoby (wspolne/wyniki.js — ten sam ekran w UR i KJ; w Panelu pełny raport).
  // Właściciel 19.12: KPI — moje i zespołu (HalaWyniki, sekcja Zespół z serwera); pozycja paska, więc bez powrotu do „Więcej”.
  Lider.ekrany.wyniki = { rysuj: el => HalaWyniki.rysuj(el, hala, { tryb: 'moje', klucz: 'lider-wyniki', tytul: 'KPI' }) };
  // 14.12 (właściciel): bez plakietki z liczbą odrzuconych na „Więcej” (pozycji „Nie wysłane” też już nie ma).
  Lider.poRysowaniu.push(() => Lider.plakietka('wiecej', 0));
  Lider.poRysowaniu.push(() => Lider.plakietka('zlecenia', HalaZlecenia.doZrobienia(hala, Lider.dzialZlecen())));
  // D56: „Skanuj” na wierzchu każdego ekranu — skan maszyny → zadanie, awaria albo nieprawidłowość.
  if (window.HalaDzialania) HalaDzialania.przyciskSkanu(hala, { zlecenia: Lider.dzialZlecen, otworzZlecenia: () => Lider.pokazEkran('zlecenia'),
                                                               komunikat: t => Lider.komunikat(t, 'info') });
  HalaZlecenia.sledz(hala, Lider.dzialZlecen, (z, o) => {
    // Zwrócone przez kierownika (klient 0.16.0) to nie nowe zlecenie — mówimy, że wróciło, i z jaką uwagą.
    const tytul = HalaZlecenia.opisPowiadomienia(z, o);
    Lider.komunikat(tytul, 'info', 'zlecenie-' + z.id);
    Lider.powiadom(W.tytulPowiadomieniaZadania(o), (z.dane || {}).tytul || '', { tag: 'zlecenie-' + z.id, adres: '#zlecenia' });
  });
  // 17.12 (właściciel): „Auto czeka na załadunek” — okno dla działu Magazyn, osobno dla każdego auta, „Rozumiem” pamiętane dla osoby.
  if (HalaZlecenia.pilnujZaladunku) {
    HalaZlecenia.pilnujZaladunku(hala, { zlecenia: Lider.dzialZlecen, get otworzSpedycje() { return Lider.otworzSpedycjeZadania(); },
                                         dzwiek: () => { if (window.HalaDzwieki) window.HalaDzwieki.zagraj('pilne'); } });
  }

  Lider.plakietka = (nazwa, liczba) => {
    const el = document.querySelector(`[data-plakietka="${nazwa}"]`);
    if (!el) return;
    el.hidden = !liczba;
    el.textContent = liczba > 99 ? '99+' : (liczba || '');      // jak UR i KJ — plakietka paska nie wychodzi poza pozycję
  };

  $('okno-zamknij').addEventListener('click', () => Lider.zamknijOkno());
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && Lider.oknoOtwarte()) Lider.zamknijOkno(); });

  /* Liczniki przestoju co sekundę, pełne przerysowanie co 20 s — kolor checklisty zmienia się z upływem czasu. */
  setInterval(() => {
    if (!hala.zalogowany()) return;
    const teraz = hala.teraz();
    for (const el of document.querySelectorAll('[data-od]')) {
      const od = +el.dataset.od;
      if (od) el.textContent = Hala.formatLicznika(teraz - od);
    }
  }, 1000);
  setInterval(() => Lider.narysuj(), 20000);

  // ------------------------------------------------------------ okno po zamknięciu karty

  /* Zgłoszenie liderów 2026-11-26 (iPhone): aparat zdjęcia potrafi zabić kartę aplikacji — po powrocie lider lądował na ekranie Zmiana
     „w menu głównym”, bez formularza ze zdjęciami. Skoro w telefonie czeka świeży szkic formularza zlecenia/pozycji (zlecenia.js:
     hala.brudnopis, najwyżej 36 h), wracamy od razu do Zleceń — tam formularz wstaje ze zdjęciami i tekstem. Raz na start karty. */
  let wrocono = false;
  async function wrocDoSzkicuZdjec() {
    if (wrocono) return;
    wrocono = true;
    try {
      if (Lider.stan.ekran !== 'zmiana' || !Lider.ekranDostepny('zlecenia')) return;
      for (const klucz of ['zlecenia.pozycja', 'zlecenia.formularz']) {
        const d = await hala.brudnopis.odczytaj(klucz);
        if (d && typeof d === 'object' && d.czas && Date.now() - d.czas < 36 * 3600000) {
          if (Lider.stan.ekran === 'zmiana' && !Lider.oknoOtwarte()) Lider.pokazEkran('zlecenia', { bezHistorii: true });
          return;
        }
      }
    } catch (e) { /* bez szkicu zostajemy na ekranie startowym */ }
  }

  async function przywrocOkno() {
    const o = await hala.brudnopis.odczytaj('okno');
    if (!o || Lider.oknoOtwarte()) return;
    const fn = Lider.oknaPoStarcie[o.klucz];
    if (fn) { try { fn(o.parametry || {}); } catch (e) { console.error(e); } }
  }

  // ------------------------------------------------------------ start

  hala.na('zmiana', () => Lider.narysuj());
  hala.na('slowniki', () => Lider.narysuj());
  hala.na('sesja', () => pokazSesje());
  hala.na('polaczenie', () => rysujPasek());
  /* Zlecenie.przyjete odrzucone przez serwer (id zlecenia → powód): z listy „Nie wysłane” w telefonie (po restarcie też) i na żywo. */
  async function odswiezOdrzucenia() {
    try {
      const lista = await hala.odrzucone();
      const m = {};
      for (const o of lista) if (o.zd && o.zd.typ === 'zlecenie.przyjete' && o.zd.obiekt) m[o.zd.obiekt] = o.powod || 'odrzucone';
      Lider.stan.przyjecie.odrzucone = m;
      Lider.narysuj();
    } catch (e) { /* bez listy — blokada działa bez powodu */ }
  }
  let ostatnieOdrzucone = -1, ostatnieCzekajace = 0;
  hala.na('kolejka', k => {
    Lider.stan.kolejka = k; rysujPasek();
    // W22 (2026-12-06): pusty ekran „Nie wysłane” podaje, ile zapisów czeka — po zmianie tej liczby rysuje się od nowa.
    const czeka = (k.moje || 0) + (k.pliki || 0);
    // Recenzja 7.12 (nr 3): przy liście odrzuconych liczba czekających nie przerysowuje ekranu (każdy krok wysyłki migał „Wczytuję…”).
    if (czeka !== ostatnieCzekajace) { ostatnieCzekajace = czeka; if (W.bezOdrzuconych(k)) odswiezOdrzucone(); }
    if (k.odrzucone !== ostatnieOdrzucone) { ostatnieOdrzucone = k.odrzucone; odswiezOdrzucenia(); odswiezOdrzucone(); }
  });
  /* Właściciel 2026-12-14: o odrzuconym zapisie dowiaduje się tylko autor na swoim telefonie — jeden krótki dymek (Hala.ZAPIS_NIE_WSZEDL),
     bez powodu i bez licznika; zapis przekazany za kogoś (D78) — nic. Odrzucone „Przyjmuję zadania” dalej każe przy checkliście
     dotknąć jeszcze raz (to ta sama prośba „zrób go jeszcze raz”, w miejscu, gdzie się to robi). */
  hala.na('odrzucone', e => {
    if (!hala.mojZapis(e)) return;
    const { zdarzenie, powod } = e;
    if (zdarzenie && zdarzenie.typ === 'zlecenie.przyjete' && zdarzenie.obiekt) { Lider.stan.przyjecie.odrzucone[zdarzenie.obiekt] = powod || 'odrzucone'; Lider.narysuj(); }
    Lider.komunikat(Hala.ZAPIS_NIE_WSZEDL, 'blad');
    rysujPasek();
  });
  hala.na('konflikt', e => {
    if (!hala.mojZapis(e)) return;                 // 14.12: tylko autor na swoim telefonie
    const { zdarzenie, uwaga } = e;
    if (zdarzenie.typ === 'zlecenie.przyjete' && zdarzenie.obiekt) { Lider.stan.przyjecie.odrzucone[zdarzenie.obiekt] = uwaga || 'konflikt'; Lider.narysuj(); }
    Lider.stan.konflikty.unshift({ typ: zdarzenie.typ, czas: zdarzenie.czas, uwaga });
    Lider.stan.konflikty.length = Math.min(Lider.stan.konflikty.length, 30);
    odswiezOdrzucone();
    Lider.komunikat(`${Lider.nazwaTypu(zdarzenie.typ)}: ${uwaga}`, 'blad');
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await hala.start();
    } catch (e) {
      document.body.innerHTML = `<p class="blad" style="padding:20px">Telefon nie otworzył pamięci aplikacji (${esc(e.message)}).
        Wyjdź z trybu prywatnego przeglądarki albo zwolnij miejsce i otwórz aplikację ponownie.</p>`;
      return;
    }
    // Otwarte dotknięciem powiadomienia (./#zlecenia) — ekran z adresu; bez zalogowania czeka w Lider.stan.ekran.
    if (location.hash) {
      otworzZAdresu(location.hash);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* zostaje w adresie */ }
    }
    try { history.replaceState({ lider: Lider.stan.ekran }, ''); } catch (e) { /* bez historii */ }      // wpis startowy — Wstecz do niego wraca na ekran główny
    pokazSesje();
    // Wygląd z konta przy sesji przywróconej z pamięci (wtedy nie ma zdarzenia „sesja”, które łapie HalaKonto.pilnujWygladu).
    HalaKonto.synchronizujWyglad(hala);   // bez zalogowania: wygląd urządzenia (recenzja 11.12, R2)
    // Pływający „Skanuj QR” (D56, HalaDzialania.przyciskSkanu) powstaje przed hala.start(), gdy sesji jeszcze nie ma, i chowa się;
    // sesja przywrócona z pamięci nie wysyła zdarzenia „sesja”, więc po ponownym otwarciu aplikacji przycisk zostawał schowany
    // do wylogowania i zalogowania (przegląd hali 2026-12-05). Pokazujemy go według stanu po starcie.
    const fabSkanu = document.getElementById('hala-skan-fab');
    if (fabSkanu) fabSkanu.hidden = !hala.zalogowany();
    // R-5 (2026-12-07): bez paska dźwięku — stan dźwięku mówi dzwonek w nagłówku (HalaNaglowek).
    HalaNaglowek.zamontuj(hala, { zrodla: () => [
      ...HalaZlecenia.wierszeDla(hala, Lider.dzialZlecen()).map(z => ({ grupa: 'Zadania', tytul: `${z.numer} · ${z.tytul}`,
        opis: [z.maszyna, z.dlaKogo, z.zlecil].filter(Boolean).join(' · '), znacznik: z.etykieta, szukaj: z.opis,
        otworz: () => { Lider.pokazEkran('zlecenia'); HalaNaglowek.zaznacz(z.id); } })),
      ...Lider.awarieDoSzukania().map(a => ({ grupa: 'Awarie', tytul: `${a.numer} · ${a.maszynaNazwa}`, opis: [a.priorytetNazwa, a.mechanik].filter(Boolean).join(' · '),
        znacznik: a.etykieta, szukaj: a.opis, otworz: () => Lider.pokazEkran('awarie') })),
    ],
    // 2026-12-10: dzwonek „Powiadomienia” — lista i ustawienia (dawniej w oknie konta). lokalne: Lider sam pokazuje powiadomienia przy otwartej karcie.
    powiadomienia: {
      opis: Lider.magazyn() ? 'Zadania (także cykliczne) Magazynu od kierownika.' : 'Przypomnienia z zadań cyklicznych, alerty jakości i zadania od kierownika.',
      lokalne: true, komunikat: Lider.komunikat, idz: w => otworzZAdresu('#' + (w.adres || 'zlecenia')),
    } });
    setTimeout(rysujPasek, LASKA_MS + 500);   // po okresie łaski pasek mówi prawdę
    // Nowa wersja: odświeża sama, ale nie przy otwartym oknie (formularz, okno awarii) — aktualizacja.js.
    HalaAktualizacja.pilnuj({ komunikat: Lider.komunikat, zajety: () => Lider.oknoOtwarte() });
  });
})();
