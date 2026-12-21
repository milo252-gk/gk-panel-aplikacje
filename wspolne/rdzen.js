/* Wspólny rdzeń telefonów GK Utrzymanie Ruchu i GK Kontrola Jakości (HalaRdzen) — etap 1 (noc 30.11/1.12.2026).

   Dlaczego: ur.js i kj.js miały te same klocki przepisane dwa razy (komunikat, zdjęcia, „Nie wysłane”, pasek połączenia,
   skaner, nagłówek zmiany). Poprawka w jednym pliku nie trafiała do drugiego. Tu jest jedna kopia — logika przeniesiona
   1:1 z identycznego kodu obu aplikacji; to, czym UR i KJ się różnią (teksty, kod aplikacji, czerwone „Usuń” w UR,
   do kogo dzwonić przy braku sieci), przychodzi PARAMETREM fabryki. Teksty dla ludzi nie są ujednolicane.

   Dlaczego plik jedzie na telefony, zanim ktokolwiek go woła: service worker (hala-siec-sw.js) po 4 s oddaje kopię
   z pamięci, więc telefon przez chwilę może mieszać pliki dwóch wydań. Gdyby nowy ur.js wołał HalaRdzen w tym samym
   wydaniu, w którym moduł się pojawia, stara kopia strony bez rdzen.js wywróciłaby aplikację. Dlatego etap 1 tylko
   kładzie plik do pamięci telefonów, a etap 2 (następne wydanie) przepina na niego ur.js i kj.js.

   Zasada pliku: przy wczytaniu NIC nie dotyka DOM, nie rejestruje słuchaczy i nie rzuca, nawet bez Hala i GKIkony
   (test w Node bez DOM). Słuchacze i elementy powstają dopiero przy wywołaniu fabryki, w tym samym miejscu ur.js/kj.js,
   w którym dziś robi to kod aplikacji, więc kolejność rejestracji słuchaczy zostaje ta sama.

   Wspólne opcje fabryk (do testów na atrapach; aplikacja ich nie podaje):
     dokument  obiekt z addEventListener/querySelectorAll (domyślnie document),
     pobierz   id na element (domyślnie dokument.getElementById).

   API (etap 2 przepina na nie ur.js i kj.js bez zmiany zachowania):

     HalaRdzen.esc(s)                      ucieczka HTML (ta sama co w ur.js/kj.js).
     HalaRdzen.ik(nazwa, rozmiar)          ikona liniowa z gk-ikony.js w <span class="ik">, bez pliku ikon pusty napis.

     HalaRdzen.komunikat()                 zwraca komunikat(tekst, rodzaj): element #komunikat w popoverze #komunikaty,
                                           rodzaj ok | alarm | uwaga | blad | brak; alarm i blad wiszą 7 s, reszta 4 s.
                                           Opcje testowe: zegar(f, ms), kasuj(id).

     HalaRdzen.zdjecia({ hala, komunikat, okno, ik?, pole? })
                                           rejestruje change/cancel na <input type=file id=pole> (domyślnie plik-zdjecia)
                                           i zwraca { zrobZdjecie(), miniatury(ids, usuwalne), wypelnijZdjecia(kontener),
                                           pokazPodglad(img), sluchajPodgladu(selektor) }.
                                           Podgląd: KJ woła sluchajPodgladu('figure.miniatura img, .zdjecie-duze img')
                                           (osobny słuchacz kliknięć); UR ma podgląd w swoim słuchaczu pola zdjęć
                                           (warunek „okno zamknięte”) i woła tam pokazPodglad(img).

     HalaRdzen.opisTypu(kontrakt, typ)     nazwa zdarzenia dla ludzi z opisu w kontrakcie (do pierwszej kropki/myślnika).
     HalaRdzen.ekranOdrzucone({ hala, kiedy, potwierdz, alarm?, pokazEkran, komunikat })
                                           ekran „Nie wysłane”: podłącza HalaKolejkaUI i „Usuń z listy” do dokumentu
                                           i zwraca definicję ekranu { zakladka: 'wiecej', rysuj, odswiez } do UR.ekran / KJ.ekran.
                                           alarm: true (UR) = potwierdz(tytul, tresc, 'Usuń', true), czyli czerwony przycisk.

     HalaRdzen.pasek({ hala, zadzwon, idz, teraz? })
                                           pasek połączenia (#pasek, KONTRAKT §9): rejestruje kliknięcie (lista „Nie wysłane”)
                                           i zwraca { LASKA_MS, rysuj(), kolejka(), ustawKolejke(k) }. ustawKolejke zapisuje stan
                                           z hala.na('kolejka'), rysuje pasek i zwraca true, gdy zmieniła się liczba odrzuconych
                                           zapisów albo zdjęć (wtedy aplikacja czyta otwartą listę od nowa). zadzwon: tekst
                                           „do lidera Utrzymania Ruchu” / „do kierownika Kontroli Jakości”.

     HalaRdzen.skanuj({ komunikat })       zwraca skanuj(tytul, podpowiedz): HalaSkaner sprawdzany przy każdym wywołaniu.
     HalaRdzen.naglowek({ hala, godzina, aplikacja })
                                           zwraca rysuj(): zmiana w #zmiana, osoba w #menu-kto, rola w #menu-rola.
                                           To nie jest HalaNaglowek (naglowek.js, Szukaj) — tylko pasek zmiany i menu.   */

(function (global) {
  'use strict';

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ik = (nazwa, rozmiar) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar) ? `<span class="ik">${global.GKIkony.html(nazwa, rozmiar)}</span>` : '');

  /* Dokument i dostęp do elementów dopiero przy wywołaniu fabryki — przy wczytaniu pliku DOM może jeszcze nie istnieć
     (a w Node nie ma go wcale). */
  function srodowisko(opcje) {
    const o = opcje || {};
    const dokument = o.dokument || (typeof document !== 'undefined' ? document : null);
    const pobierz = o.pobierz || (id => dokument.getElementById(id));
    return { dokument, pobierz };
  }

  // ------------------------------------------------------------ komunikaty

  function komunikat(opcje) {
    const { pobierz } = srodowisko(opcje);
    const o = opcje || {};
    // Zegary opakowane w funkcje strzałkowe (lekcja z palec.js: goły setTimeout wołany jako metoda rzuca „Illegal invocation”).
    const zegar = o.zegar || ((f, ms) => setTimeout(f, ms));
    const kasuj = o.kasuj || (id => clearTimeout(id));
    let komunikatZegar = null;
    /* rodzaj: ok (zielony) | alarm (czerwony) | uwaga (żółty) | bez rodzaju — ciemny, informacja. Wygląd w hala.css. */
    return (tekst, rodzaj) => {
      const k = pobierz('komunikat');
      k.textContent = tekst;
      k.className = 'komunikat ' + (rodzaj || '');
      k.hidden = false;
      // Okno (<dialog>) leży w warstwie górnej — komunikat wchodzi nad nie jako popover (hala.css: .komunikaty).
      const pudlo = pobierz('komunikaty');
      if (pudlo.showPopover) { try { pudlo.hidePopover(); } catch (e) { /* nie był otwarty */ } try { pudlo.showPopover(); } catch (e) { /* stara przeglądarka */ } }
      kasuj(komunikatZegar);
      // D64: błąd wisi 7 s jak w Panelu i Liderze — także „blad” z konto.js (wcześniej znikał po 3,5 s).
      komunikatZegar = zegar(() => { k.hidden = true; }, rodzaj === 'alarm' || rodzaj === 'blad' ? 7000 : 4000);
    };
  }

  // ------------------------------------------------------------ zdjęcia

  /* Zdjęcie jednym dotknięciem: aparat, zmniejszenie, kolejka plików w telefonie.
     zrobZdjecie zwraca id pliku (do pola typu „pliki”) albo null. Plik jedzie do huba przed
     zdarzeniem, które go wskazuje — pilnuje tego hala.js.                                      */
  function zdjecia(opcje) {
    const { dokument, pobierz } = srodowisko(opcje);
    const hala = opcje.hala;
    const ikona = opcje.ik || ik;
    const pole = () => pobierz(opcje.pole || 'plik-zdjecia');
    let wyborZdjecia = null;
    pole().addEventListener('change', async ev => {
      const plik = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      const r = wyborZdjecia; wyborZdjecia = null;
      if (!r) return;
      if (!plik) return r(null);
      try { r(await hala.dodajPlik(plik)); }
      catch (e) { opcje.komunikat(e.message || 'Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.', 'alarm'); r(null); }
    });
    // Anulowanie wyboru pliku nie wysyła 'change' — bez 'cancel' obietnica wisiałaby do następnego zdjęcia.
    pole().addEventListener('cancel', () => { const r = wyborZdjecia; wyborZdjecia = null; if (r) r(null); });
    const zrobZdjecie = () => new Promise(ok => {
      if (wyborZdjecia) wyborZdjecia(null);
      wyborZdjecia = ok;
      pole().click();
    });

    /* Miniatury: <img data-plik="id"> dostaje adres dopiero po odczycie (lokalny blob
       albo plik z huba) — wypelnijZdjecia(kontener) po każdym narysowaniu.            */
    const miniatury = (ids, usuwalne) => (ids || []).map(id =>
      `<figure class="miniatura"><img data-plik="${esc(id)}" alt="Zdjęcie">${usuwalne
        ? `<button type="button" class="usun-zdjecie" data-usun-zdjecie="${esc(id)}" aria-label="Usuń zdjęcie">${ikona('zamknij', 18)}</button>` : ''}</figure>`).join('');
    const wypelnijZdjecia = async kontener => {
      for (const img of (kontener || dokument).querySelectorAll('img[data-plik]:not([src])')) {
        try { img.src = await hala.adresPliku(img.dataset.plik); } catch (e) { /* bez podglądu */ }
      }
    };

    /* Dotknięcie miniatury = zdjęcie na cały ekran. Od 14.12.2026 (właściciel) powiększenie NAD oknem (powiekszenie() niżej):
       okno aplikacji nie znika, strzałki po zdjęciach tej samej grupy (.zdjecia, .porownanie, [data-galeria]). Bez DOM
       (testy w Node) i bez <img> w dokumencie — dawne okno „Zdjęcie”. */
    const PODPIS = 'figure.miniatura img, .zdjecie-duze img';
    const pokazPodglad = img => {
      const grupa = img && img.closest && img.closest('[data-galeria], .zdjecia, .porownanie');
      const obrazy = grupa ? Array.from(grupa.querySelectorAll(PODPIS)).filter(x => x.src) : [img];
      if (!obrazy.includes(img)) obrazy.splice(0, obrazy.length, img);
      const podpis = x => {
        const f = x.closest && x.closest('figure');
        const c = f && f.querySelector('figcaption');
        return (c && c.textContent.trim()) || 'Zdjęcie';
      };
      const zamknij = (img && img.closest) ? powiekszenie({ dokument, lista: obrazy.map(x => ({ adres: x.src, podpis: podpis(x) })),
        nr: obrazy.indexOf(img), zrodlo: img, ik: ikona }) : null;
      if (!zamknij) opcje.okno({ tytul: 'Zdjęcie', tresc: `<img class="podglad-zdjecia" src="${esc(img.src)}" alt="Zdjęcie">` });
    };
    const sluchajPodgladu = selektor => {
      dokument.addEventListener('click', ev => {
        const img = ev.target.closest && ev.target.closest(selektor);
        if (!img || !img.src) return;
        pokazPodglad(img);
      });
    };

    return { zrobZdjecie, miniatury, wypelnijZdjecia, pokazPodglad, sluchajPodgladu };
  }

  // ------------------------------------------------------------ powiększenie zdjęcia

  /* Powiększenie zdjęcia NAD oknem (właściciel 14.12.2026; ten sam wzór co Panel SP oknoPowiekszenia, GK Flota Zdjecia.podglad
     i GK Produkcja Lider.powiekszenie): <dialog>.showModal() w warstwie górnej przeglądarki — okno aplikacji zostaje pod spodem
     z tym samym przewinięciem i wpisanym tekstem; zamknięcie wraca fokusem na zdjęcie. Kilka zdjęć: strzałki (przyciski,
     klawisze strzałek, przesunięcie palcem) i licznik „2 z 5”. Esc zamyka tylko powiększenie (słuchacz na window w fazie
     przechwytywania — przed oknem aplikacji). Bez showModal (stara przeglądarka) — div z z-index ponad oknem.
     opcje: { lista: [{ adres, podpis }], nr, zrodlo, dokument?, okno? (window), ik? }. Zwraca funkcję zamykającą albo null. */
  function powiekszenie(opcje) {
    const o = opcje || {};
    const dokument = o.dokument || (typeof document !== 'undefined' ? document : null);
    const okno = o.okno || (typeof window !== 'undefined' ? window : null);
    const lista = (o.lista || []).filter(z => z && z.adres);
    if (!dokument || typeof dokument.createElement !== 'function' || !dokument.body || !okno || !lista.length) return null;
    const ikona = o.ik || ik;
    const stare = dokument.getElementById('hala-powiekszenie');
    if (stare && stare._zamknij) stare._zamknij(); else if (stare) stare.remove();
    let biezacy = Math.min(Math.max(0, o.nr || 0), lista.length - 1);
    const wiele = lista.length > 1;
    const zDialogiem = typeof dokument.createElement('dialog').showModal === 'function';
    const tlo = dokument.createElement(zDialogiem ? 'dialog' : 'div');
    tlo.id = 'hala-powiekszenie';
    tlo.className = 'hala-powiekszenie';
    if (!zDialogiem) { tlo.setAttribute('role', 'dialog'); tlo.setAttribute('aria-modal', 'true'); }
    const strzalka = (krok, nazwa, opis) => `<button type="button" class="maly hala-powiekszenie-strzalka" data-krok="${krok}"
      aria-label="${opis}" title="${opis}">${ikona(nazwa, 20)}</button>`;
    tlo.innerHTML = `<div class="hala-powiekszenie-pasek"><span class="hala-powiekszenie-podpis"></span>
        ${wiele ? '<span class="hala-powiekszenie-licznik" aria-live="polite"></span>' : ''}
        <button type="button" class="maly" data-zamknij-powiekszenie aria-label="Zamknij powiększenie">${ikona('zamknij', 18)}Zamknij</button></div>
      <div class="hala-powiekszenie-ramka">${wiele ? strzalka(-1, 'szewron-lewo', 'Poprzednie zdjęcie') : ''}<img alt="">${
        wiele ? strzalka(1, 'szewron-prawo', 'Następne zdjęcie') : ''}</div>`;
    const obraz = tlo.querySelector('img');
    const pokaz = () => {
      const z = lista[biezacy];
      obraz.src = z.adres;
      obraz.alt = z.podpis || 'Zdjęcie';
      tlo.querySelector('.hala-powiekszenie-podpis').textContent = z.podpis || '';
      tlo.setAttribute('aria-label', z.podpis || 'Podgląd zdjęcia');
      const licznik = tlo.querySelector('.hala-powiekszenie-licznik');
      if (licznik) licznik.textContent = `${biezacy + 1} z ${lista.length}`;
    };
    const krok = k => { if (!wiele) return; biezacy = (biezacy + k + lista.length) % lista.length; pokaz(); };
    const powrot = o.zrodlo || dokument.activeElement;
    const naKlawisz = e => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); zamknij(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopPropagation(); e.preventDefault(); krok(e.key === 'ArrowLeft' ? -1 : 1); }
    };
    function zamknij() {
      okno.removeEventListener('keydown', naKlawisz, true);
      if (zDialogiem && tlo.open) tlo.close();
      tlo.remove();
      if (powrot && dokument.contains(powrot) && powrot.focus) powrot.focus({ preventScroll: true });
    }
    tlo._zamknij = zamknij;
    // Esc na <dialog> zamknąłby go sam (bez sprzątania słuchacza) — 'cancel' przejmujemy.
    tlo.addEventListener('cancel', e => { e.preventDefault(); zamknij(); });
    let przesuniete = false;
    tlo.addEventListener('click', e => {
      e.stopPropagation();          // kliknięcie w powiększeniu nie trafia do słuchaczy dokumentu (podgląd, pole zdjęć)
      if (przesuniete) { przesuniete = false; return; }
      const s = e.target.closest('.hala-powiekszenie-strzalka');
      if (s) { krok(Number(s.dataset.krok)); return; }
      if (e.target === tlo || e.target.closest('[data-zamknij-powiekszenie]') || e.target === obraz
          || e.target.classList.contains('hala-powiekszenie-ramka')) zamknij();
    });
    // Telefon: przesunięcie palcem w bok = następne / poprzednie (pionowy ruch nie zmienia zdjęcia).
    let dotyk = null;
    tlo.addEventListener('pointerdown', e => { dotyk = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
    tlo.addEventListener('pointerup', e => {
      if (!dotyk) return;
      const dx = e.clientX - dotyk[0], dy = e.clientY - dotyk[1];
      dotyk = null;
      if (wiele && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { przesuniete = true; krok(dx < 0 ? 1 : -1); }
    });
    okno.addEventListener('keydown', naKlawisz, true);
    pokaz();
    dokument.body.appendChild(tlo);
    if (zDialogiem) tlo.showModal();
    else tlo.style.setProperty('z-index', '2147483642', 'important');
    tlo.querySelector('[data-zamknij-powiekszenie]').focus();
    return zamknij;
  }

  // ------------------------------------------------------------ „Nie wysłane”

  function opisTypu(kontrakt, typ) {
    const spec = kontrakt && kontrakt.zdarzenia[typ];
    return (spec && spec.opis) ? spec.opis.split(/[.—(]/)[0].trim() : typ;
  }

  /* „Nie wysłane” = zapisy odrzucone przez serwer (na ekranie nie „hub” — tak mówią ludzie): nic nie znika samo — człowiek
     czyta powód i decyduje (KONTRAKT §5.2). */
  function ekranOdrzucone(opcje) {
    const { dokument, pobierz } = srodowisko(opcje);
    const hala = opcje.hala;
    // W22 (2026-12-06): gdy zapisy czekają w kolejce, pusty ekran nie pisze „Wszystko wysłane” (Hala.pusteNieWyslane); opcje.kolejka = () => stan kolejki.
    const pusto = () => {
      const p = global.Hala && global.Hala.pusteNieWyslane ? global.Hala.pusteNieWyslane(opcje.kolejka ? opcje.kolejka() : null) : { klasa: 'pusto ok', tekst: 'Wszystko wysłane' };
      return `<p class="${p.klasa}">${esc(p.tekst)}</p>`;
    };
    const def = {
      zakladka: 'wiecej',
      async rysuj(el) {
        el.innerHTML = '<h1>Nie wysłane</h1><div class="lista" id="lista-odrzuconych"><p class="pusto">Wczytuję…</p></div>';
        const lista = await hala.odrzucone();
        const zdjecia = await hala.odrzuconePliki();
        // Wcięcie wierszy szablonu jak w ur.js/kj.js — HTML wychodzi znak w znak ten sam.
        pobierz('lista-odrzuconych').innerHTML = (lista.map(o => `
        <article class="karta">
          <div><b>${esc(opisTypu(hala.kontrakt, o.zd.typ))}</b> <span class="slaby">${esc(opcje.kiedy(o.zd.czas, hala.teraz()))}</span></div>
          <p class="blad">${esc(o.powod)}</p>
          <details><summary>Co było w zapisie</summary><pre>${esc(JSON.stringify(o.zd.dane, null, 1))}</pre></details>
          ${global.HalaKolejkaUI.przyciskPonow(o.id)} <button type="button" data-usun-odrzucone="${esc(o.id)}">Usuń z listy</button>
        </article>`).join('') + global.HalaKolejkaUI.zdjeciaHtml(zdjecia)) || pusto();
      },
      odswiez() { /* lista czyta IndexedDB — przerysowanie na każde zdarzenie migałoby; po akcji pokazEkran() */ },
    };
    // „Spróbuj ponownie” przy zapisie i zdjęciu (etap 3) — wspólny kolejka-ui.js; po akcji lista czyta IndexedDB od nowa.
    global.HalaKolejkaUI.podlacz(dokument, hala, { odswiez: () => opcje.pokazEkran(), komunikat: (t, r) => opcje.komunikat(t, r === 'ok' ? 'ok' : 'alarm') });
    dokument.addEventListener('click', async ev => {
      const b = ev.target.closest && ev.target.closest('[data-usun-odrzucone]');
      if (!b) return;
      // UR pyta czerwonym „Usuń” (alarm), KJ zwykłym — różnica z aplikacji, nie ujednolicamy.
      const tytul = 'Usunąć z listy?', tresc = 'Ten zapis nie trafił na serwer. Po usunięciu trzeba go wprowadzić jeszcze raz.';
      if (!(await (opcje.alarm ? opcje.potwierdz(tytul, tresc, 'Usuń', true) : opcje.potwierdz(tytul, tresc, 'Usuń')))) return;
      await hala.usunOdrzucone(b.dataset.usunOdrzucone);
      opcje.pokazEkran();
    });
    return def;
  }

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  function pasek(opcje) {
    const { pobierz } = srodowisko(opcje);
    const hala = opcje.hala;
    const teraz = opcje.teraz || (() => Date.now());
    let kolejka = { oczekuje: 0, moje: 0, odrzucone: 0 };
    const START = teraz(), LASKA_MS = 5000;

    function rysuj() {
      const p = hala.polaczenie, el = pobierz('pasek');
      // Tuż po otwarciu strumień dopiero się łączy — bez okresu łaski każde odświeżenie mignęłoby „Brak sieci”.
      const laska = teraz() - START < LASKA_MS && p.online && !p.blad;
      // D64: wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia); tylko zapisy zalogowanej osoby (moje).
      const w = global.Hala.pasekPolaczenia({ zalogowany: hala.zalogowany(), polaczenie: p, kolejka, laska, zadzwon: opcje.zadzwon,
                                              komputer: !global.matchMedia('(max-width: 820px)').matches,
                                              bezKolejki: !!(global.document && global.document.getElementById('hala-czeka')) });   // liczba w żółtym pasku (raz)
      el.className = 'hala-polaczenie ' + w.klasa;
      el.textContent = w.tekst;
      // Właściciel 2026-12-14: pasek nie prowadzi już do „Nie wysłane” (odrzuconych zapisów nie pokazujemy) — zawsze tylko napis.
      el.disabled = true;
    }

    return {
      LASKA_MS,
      rysuj,
      kolejka: () => kolejka,
      /* „Nie wysłane” nie przerysowuje się przy każdym zdarzeniu (czyta IndexedDB) — ale nowe odrzucenie, „Spróbuj ponownie” z innego
         miejsca albo opróżniona kolejka zmieniają listę: true = zmieniła się liczba odrzuconych, aplikacja czyta listę od nowa. */
      ustawKolejke(k) {
        // W22: pusty ekran „Nie wysłane” podaje liczbę czekających — więc zmiana czekających przerysowuje go, ale tylko gdy odrzuconych
        // nie ma (recenzja 7.12, nr 3: przy liście odrzuconych każdy krok wysyłki kolejki dawał „Wczytuję…” i zwijał rozwinięte wpisy).
        const bezOdrzuconych = !(k.odrzucone || 0) && !(k.plikiOdrzucone || 0);
        const zmiana = (k.odrzucone || 0) !== (kolejka.odrzucone || 0) || (k.plikiOdrzucone || 0) !== (kolejka.plikiOdrzucone || 0)
          || bezOdrzuconych && ((k.moje || 0) !== (kolejka.moje || 0) || (k.pliki || 0) !== (kolejka.pliki || 0));
        kolejka = k; rysuj();
        return zmiana;
      },
    };
  }

  // ------------------------------------------------------------ skaner i nagłówek

  function skanuj(opcje) {
    // HalaSkaner sprawdzany przy każdym skanie, nie przy wczytaniu — skaner.js może dojść później (stara kopia strony).
    return async (tytul, podpowiedz) => {
      if (!global.HalaSkaner) { opcje.komunikat('Brak skanera. Odśwież aplikację.', 'alarm'); return null; }
      return global.HalaSkaner.skanuj({ tytul, podpowiedz });
    };
  }

  function naglowek(opcje) {
    const { pobierz } = srodowisko(opcje);
    const hala = opcje.hala;
    return () => {
      const z = hala.zmianaTeraz();
      // D64: „Poza zmianą” jak w Liderze; w nagłówku sama ikona konta (STYL-GK §3) — imię tylko w menu na komputerze.
      // A5 (audyt 11.12): na telefonie „Zmiana I · do 14:00” (.zm-do), na komputerze pełne godziny — jak Panel Zarządczy GK (hala.css).
      pobierz('zmiana').innerHTML = z ? `<b>${esc(z.nazwa)}</b> <span class="zm-godziny">${esc(opcje.godzina(z.od))}–${esc(opcje.godzina(z.do))}</span><span class="zm-do"> · do ${esc(opcje.godzina(z.do))}</span>` : '<span>Poza zmianą</span>';
      pobierz('menu-kto').textContent = hala.pracownik ? hala.pracownik.nazwa : '';   // nagłówek menu na komputerze, jak w Panelu Zarządczym SP
      pobierz('menu-rola').textContent = hala.pracownik ? global.Hala.nazwaRoliMenu(hala.pracownik, hala.kontrakt, opcje.aplikacja) : '';   // 2026-11-23: rola pod imieniem, program stały
    };
  }

  const HalaRdzen = { esc, ik, komunikat, zdjecia, powiekszenie, opisTypu, ekranOdrzucone, pasek, skanuj, naglowek };
  global.HalaRdzen = HalaRdzen;
  if (typeof module !== 'undefined' && module.exports) module.exports = HalaRdzen;
})(typeof window !== 'undefined' ? window : globalThis);
