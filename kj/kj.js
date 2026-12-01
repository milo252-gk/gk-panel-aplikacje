/* Aplikacja Kontroli Jakości — rdzeń: logowanie, pasek połączenia, nawigacja,
   wspólne klocki ekranów (liczniki ±, zdjęcia, okna, komunikaty).

   Całą łączność, pracę bez sieci i pamięć w telefonie daje hala.js. Tu jest
   tylko: zaloguj → słuchaj zmian → narysuj ekran z adresu (#plan, #alert/<id>…).
   Co pokazać, liczy widok.js (KJWidok). Ekrany rejestrują się w KJ.ekrany
   z osobnych plików (alerty.js, proba.js, reklamacje.js, analiza.js, katalog.js),
   a start rusza po ich wczytaniu (DOMContentLoaded).                            */

(function (global) {
  'use strict';

  const W = global.KJWidok;
  const $ = id => document.getElementById(id);
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const hala = global.Hala.utworz({ aplikacja: 'kj', typy: ['proba', 'partia', 'alert', 'reklamacja', 'zlecenie', 'awaria', 'zgloszenie'], dni: 30 });

  const KJ = global.KJ = { hala, W, $, esc, ekrany: {}, biezacy: null,
    ik: (nazwa, rozmiar) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar) ? `<span class="ik">${global.GKIkony.html(nazwa, rozmiar)}</span>` : '') };   // ikona liniowa z gk-ikony.js w <span class="ik">

  // ------------------------------------------------------------ uprawnienia i dane

  KJ.mozna = (typ, slownik) => W.mozna(hala.kontrakt, hala.pracownik, typ, slownik);
  KJ.kierownikKJ = () => !!hala.pracownik && (hala.pracownik.role || []).some(r => r === 'kierownik_kj' || r === 'admin');
  KJ.prog = () => Number(hala.ustawienie('prog_brakow_proc', 5));

  /* Każdy zapis zdarzenia z ekranów KJ idzie tędy: hala.zapisz rzuca (nikt nie zalogowany, brak wymaganego pola,
     pełna pamięć telefonu), a wcześniej taki błąd ginął bez słowa — „Zapisz” po prostu nic nie robił.
     true = zapis jest w kolejce telefonu; false = nie zapisano (komunikat już pokazany, formularz zostaje). */
  KJ.zapisz = async (typ, obiekt, dane) => {
    try { await hala.zapisz(typ, obiekt, dane); return true; }
    catch (e) { console.error(e); KJ.komunikat(W.komunikatBleduZapisu(e), 'alarm'); return false; }
  };

  // ------------------------------------------------------------ komunikaty i okna

  let komunikatZegar = null;
  /* rodzaj: ok (zielony) | alarm (czerwony) | uwaga (żółty) | bez rodzaju — ciemny, informacja. Wygląd w hala.css. */
  KJ.komunikat = (tekst, rodzaj) => {
    const k = $('komunikat');
    k.textContent = tekst;
    k.className = 'komunikat ' + (rodzaj || '');
    k.hidden = false;
    // Okno (<dialog>) leży w warstwie górnej — komunikat wchodzi nad nie jako popover (hala.css → .komunikaty).
    const pudlo = $('komunikaty');
    if (pudlo.showPopover) { try { pudlo.hidePopover(); } catch (e) { /* nie był otwarty */ } try { pudlo.showPopover(); } catch (e) { /* stara przeglądarka */ } }
    clearTimeout(komunikatZegar);
    // D64: błąd wisi 7 s jak w Panelu i Liderze — także „blad” z konto.js (wcześniej znikał po 3,5 s).
    komunikatZegar = setTimeout(() => { k.hidden = true; }, rodzaj === 'alarm' || rodzaj === 'blad' ? 7000 : 4000);
  };

  /* Okno z pytaniem. przyciski: [{tekst, wartosc, glowny?, alarm?}]. Zwraca wartość
     klikniętego przycisku, a przy „Wstecz”/Esc — null. Pola w treści czyta wywołujący
     z wyniku (formularz przekazuje FormData w polu dane).                          */
  KJ.okno = ({ tytul, tresc, przyciski }) => new Promise(ok => {
    const o = $('okno');
    const lista = przyciski || [{ tekst: 'OK', wartosc: true, glowny: true }];
    // Przycisk z wartością false (Anuluj) nie wysyła formularza — inaczej Enter w polu
    // tekstowym „kliknąłby” pierwszy przycisk, czyli właśnie Anuluj.
    o.innerHTML = `<form class="okno-tresc">
      <h2>${esc(tytul)}</h2><div class="okno-cialo">${tresc || ''}</div>
      <p class="blad" role="alert" hidden></p>
      <div class="okno-przyciski">${lista.map((p, i) =>
        `<button type="${p.wartosc === false ? 'button' : 'submit'}" value="${i}" class="${p.glowny ? 'glowny' : ''} ${p.alarm ? 'alarm' : ''}">${esc(p.tekst)}</button>`).join('')}</div></form>`;
    const f = o.querySelector('form');
    const zamknij = wynik => { o.close(); o.innerHTML = ''; ok(wynik); };
    for (const b of f.querySelectorAll('button[type="button"][value]')) b.addEventListener('click', () => zamknij({ wartosc: false, dane: new FormData(f) }));
    f.addEventListener('submit', ev => {
      const i = ev.submitter && ev.submitter.value !== undefined ? +ev.submitter.value : lista.findIndex(p => p.wartosc !== false);
      const p = lista[i];
      if (p && p.sprawdz) {
        const blad = p.sprawdz(new FormData(f), f);      // jak UR.okno: (dane, formularz)
        if (blad) { ev.preventDefault(); const b = f.querySelector('.blad'); b.textContent = blad; b.hidden = false; b.scrollIntoView({ block: 'nearest' }); return; }
      }
      ev.preventDefault();
      zamknij(p ? { wartosc: p.wartosc, dane: new FormData(f) } : null);
    });
    // Komunikat walidacji znika, gdy człowiek zaczyna poprawiać (inaczej wisiał do następnego kliknięcia).
    for (const zd of ['input', 'change']) f.addEventListener(zd, () => { const b = f.querySelector('.blad'); if (b && !b.hidden) b.hidden = true; });
    // Enter w polu (klawiatura „OK”, czytnik kodów kończący Enterem) NIE wysyła okna — jak w formularzach
    // (przyZapisie): skan numeru partii w oknie „Partia brakowa” od razu oznaczał partię, zanim wpisano ilość.
    f.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.preventDefault(); });
    o.oncancel = ev => { ev.preventDefault(); zamknij(null); };      // Esc / „wstecz” — jedna obsługa na okno
    o.showModal();
    // showModal sam stawia fokus na pierwszym polu, a to na telefonie otwiera klawiaturę i zasłania pół okna (reguła jak w UR.okno):
    // pole dostaje fokus tylko, gdy pisanie jest głównym zadaniem okna (bez data-bez-fokusu); inaczej — pierwszy przycisk.
    const pierwsze = o.querySelector('textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio])');
    if (pierwsze && pierwsze.dataset.bezFokusu === undefined) pierwsze.focus();
    else { const b = o.querySelector('.okno-przyciski button'); if (b) b.focus(); }
  });

  /* Obsługa „Zapisz” formularza: raz naraz (W.raz) i przycisk wyszarzony na czas zapisu,
     żeby kontroler widział, że dotknięcie zadziałało. */
  KJ.przyZapisie = (form, zapisz) => {
    const raz = W.raz(async () => {
      const przyciski = form.querySelectorAll('button[type="submit"]');
      przyciski.forEach(b => { b.disabled = true; });
      // Błąd poza samym zapisem (brudnopis, okno) też ma być widać — wcześniej przycisk tylko wracał do życia.
      try { await zapisz(form); } catch (e) { console.error(e); KJ.komunikat(W.komunikatBleduZapisu(e), 'alarm'); }
      finally { przyciski.forEach(b => { b.disabled = false; }); }
    });
    form.addEventListener('submit', ev => { ev.preventDefault(); raz(); });
    // Enter w polu (klawiatura telefonu „Dalej/OK” albo czytnik kodów kończący Enterem) NIE zapisuje całego
    // formularza — czytnik w polu zlecenia zapisywał próbę bez wad i zdjęć.
    form.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'submit') ev.preventDefault();
    });
  };

  KJ.potwierdz = async (tytul, tresc, tak) => {
    const w = await KJ.okno({ tytul, tresc: tresc ? `<p>${esc(tresc)}</p>` : '', przyciski: [
      { tekst: 'Anuluj', wartosc: false }, { tekst: tak || 'Tak', wartosc: true, glowny: true }] });
    return !!(w && w.wartosc);
  };

  // ------------------------------------------------------------ zdjęcia

  /* Zdjęcie jednym dotknięciem: aparat → zmniejszenie → kolejka plików w telefonie.
     Zwraca id pliku (do pola typu „pliki”) albo null. Plik jedzie do huba przed
     zdarzeniem, które go wskazuje — pilnuje tego hala.js.                          */
  let wyborZdjecia = null;
  $('plik-zdjecia').addEventListener('change', async ev => {
    const plik = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    const r = wyborZdjecia; wyborZdjecia = null;
    if (!r) return;
    if (!plik) return r(null);
    try { r(await hala.dodajPlik(plik)); }
    catch (e) { KJ.komunikat(e.message || 'Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.', 'alarm'); r(null); }
  });
  // Anulowanie wyboru pliku nie wysyła 'change' — bez 'cancel' obietnica wisiałaby do następnego zdjęcia.
  $('plik-zdjecia').addEventListener('cancel', () => { const r = wyborZdjecia; wyborZdjecia = null; if (r) r(null); });
  KJ.zrobZdjecie = () => new Promise(ok => {
    if (wyborZdjecia) wyborZdjecia(null);
    wyborZdjecia = ok;
    $('plik-zdjecia').click();
  });

  /* Miniatury: <img data-plik="id"> dostaje adres dopiero po odczycie (lokalny blob
     albo plik z huba) — KJ.wypelnijZdjecia(kontener) po każdym narysowaniu.       */
  KJ.miniatury = (ids, usuwalne) => (ids || []).map(id =>
    `<figure class="miniatura"><img data-plik="${esc(id)}" alt="Zdjęcie">${usuwalne
      ? `<button type="button" class="usun-zdjecie" data-usun-zdjecie="${esc(id)}" aria-label="Usuń zdjęcie">${KJ.ik('zamknij', 18)}</button>` : ''}</figure>`).join('');
  KJ.wypelnijZdjecia = async kontener => {
    for (const img of (kontener || document).querySelectorAll('img[data-plik]:not([src])')) {
      try { img.src = await hala.adresPliku(img.dataset.plik); } catch (e) { /* bez podglądu */ }
    }
  };
  // Dotknięcie miniatury = zdjęcie na cały ekran.
  document.addEventListener('click', ev => {
    const img = ev.target.closest && ev.target.closest('figure.miniatura img, .zdjecie-duze img');
    if (!img || !img.src) return;
    KJ.okno({ tytul: 'Zdjęcie', tresc: `<img class="podglad-zdjecia" src="${esc(img.src)}" alt="Zdjęcie">` });
  });

  // ------------------------------------------------------------ licznik ±

  /* Duży licznik dla rękawic: − [liczba] +. Wartość czyta i zapisuje ekran przez
     data-licznik="nazwa"; zdarzenie 'input' leci z pola jak przy zwykłym wpisywaniu. */
  KJ.licznik = (nazwa, wartosc, opis, male) =>
    `<div class="licznik ${male ? 'male' : ''}" data-licznik="${esc(nazwa)}">
      ${opis ? `<span class="licznik-opis">${esc(opis)}</span>` : ''}
      <button type="button" data-krok="-1" aria-label="Mniej">−</button>
      <input type="number" inputmode="numeric" min="0" step="1" name="${esc(nazwa)}" value="${esc(wartosc)}" aria-label="${esc(opis || nazwa)}">
      <button type="button" data-krok="1" aria-label="Więcej">+</button>
    </div>`;
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('.licznik button[data-krok]');
    if (!b) return;
    const pole = b.parentElement.querySelector('input');
    pole.value = Math.max(0, (parseInt(pole.value, 10) || 0) + (+b.dataset.krok));
    // Ekran może odróżnić „+” od pisania z klawiatury (np. brak z „+” podnosi sprawdzone, literówka — nie).
    pole.dataset.zPrzycisku = '1';
    pole.dispatchEvent(new Event('input', { bubbles: true }));
    delete pole.dataset.zPrzycisku;
  });

  // ------------------------------------------------------------ skaner

  KJ.skanuj = async (tytul, podpowiedz) => {
    if (!global.HalaSkaner) { KJ.komunikat('Brak skanera. Odśwież aplikację.', 'alarm'); return null; }
    return global.HalaSkaner.skanuj({ tytul, podpowiedz });
  };

  // ------------------------------------------------------------ nawigacja

  KJ.ekran = (nazwa, def) => { KJ.ekrany[nazwa] = def; };
  // Zlecenia od kierownika (Panel → dział „kj”): stała zakładka Zlecenia (D64, jak Lider i UR); do zrobienia stoją też
  // na górze Planu (UI etap 2, proba.js). Adres „#zlecenia” (push z huba) otwiera zakładkę.
  /* Przyjęcie checklisty działu „kj” (zgłoszenie właściciela 2026-11-26: jak w Magazynie, także jako kierownik) — przycisk „Przyjmuję zlecenia” na
     karcie checklisty w Zleceniach (to samo zdarzenie zlecenie.przyjete co „Biorę”); tylko nieprzyjęta checklista tego działu bez cudzego wykonawcy. */
  const przyjmijChecklisty = z => {
    const o = hala.obiekt('zlecenie', z.id), d = (o && o.dane) || {}, role = (hala.pracownik && hala.pracownik.role) || [];
    return !!o && d.dzial === 'kj' && !d.przyjal && role.some(r => ['kontroler', 'kierownik_kj'].includes(r))
      && !(d.wykonawca && d.wykonawca !== (hala.pracownik || {}).id);
  };
  /* Pulpit (właściciel 2026-11-27, P2): kafelki liczb jak w GK Utrzymanie Ruchu — co czeka na Kontrolę Jakości teraz. */
  KJ.ekran('pulpit', {
    rysuj(el) {
      const zmiana = hala.zmianaTeraz();
      const p = W.pulpit({
        plan: W.planZmiany({ slowniki: hala.slowniki, proby: hala.obiekty('proba'), zmiana }),
        alerty: W.listaAlertow({ alerty: hala.obiekty('alert'), slowniki: hala.slowniki, pracownicy: hala.pracownicy, teraz: hala.teraz() }),
        partie: W.listaPartii({ partie: hala.obiekty('partia'), slowniki: hala.slowniki }),
        reklamacje: W.listaReklamacji({ reklamacje: hala.obiekty('reklamacja'), slowniki: hala.slowniki, pracownicy: hala.pracownicy }),
        zlecenia: global.HalaZlecenia.doZrobienia(hala, { dzial: 'kj' }),
      });
      el.innerHTML = `<h1>Pulpit</h1>` + (p.spokoj ? `<p class="spokoj pusto ok">${KJ.ik('haczyk', 18)}Wszystko w porządku — nic nie czeka</p>`
        : `<div class="hala-kafelki pulpit-kafelki">${p.kafelki.map(x => `<a class="${esc(x.klasa)}" href="${esc(x.adres)}" data-kafel="${esc(x.kod)}"><span class="etykieta">${esc(x.etykieta)}</span><b>${x.liczba}</b></a>`).join('')}</div>`);
    },
  });
  KJ.ekran('zlecenia', { rysuj: el => global.HalaZlecenia.rysuj(el, hala, { dzial: 'kj', komunikat: t => KJ.komunikat(t, 'ok'), przyjmijChecklisty }) });
  global.HalaZlecenia.sledz(hala, () => ({ dzial: 'kj' }), (z, o) => KJ.komunikat(global.HalaZlecenia.opisPowiadomienia(z, o)));
  // D56: „Skanuj” na wierzchu każdego ekranu — skan maszyny → zadanie, awaria albo nieprawidłowość.
  // P2 (właściciel 2026-11-27): na Pulpicie i w Próbkowaniu ten sam pasek „Skanuj QR” zaczyna próbę (skan stanowiska — dawny pomarańczowy
  // przycisk „Skanuj stanowisko” w treści); na pozostałych ekranach jak w UR i GK Produkcja: menu maszyny (zadanie, awaria, nieprawidłowość).
  if (global.HalaDzialania) global.HalaDzialania.przyciskSkanu(hala, { zlecenia: () => ({ dzial: 'kj' }), otworzZlecenia: () => KJ.idz('zlecenia'),
    komunikat: t => KJ.komunikat(t, 'ok'),
    akcja: () => {
      if (!KJ.biezacy || !['pulpit', 'plan'].includes(KJ.biezacy.nazwa) || !KJ.mozna('proba.zarejestrowana')) return false;
      KJ.idz('proba/skanuj');
      return true;
    } });
  KJ.idz = adres => { if (location.hash !== '#' + adres) location.hash = adres; else pokazEkran(); };

  function adres() {
    // P2 (2026-11-27): start na Pulpicie (jak UR); nieznany adres też tam.
    const [nazwa, ...reszta] = (location.hash.replace(/^#/, '') || 'pulpit').split('/');
    // Zepsute „%” w adresie (np. ręcznie wpisane) nie może wywrócić nawigacji — wtedy bez parametru.
    let parametr = null;
    try { parametr = reszta.map(decodeURIComponent).join('/') || null; } catch (e) { parametr = null; }
    return { nazwa: KJ.ekrany[nazwa] ? nazwa : 'pulpit', parametr };
  }

  function pokazEkran() {
    if (!hala.zalogowany()) return;
    const a = adres();
    const def = KJ.ekrany[a.nazwa];
    KJ.biezacy = Object.assign({ def }, a);
    const zakladka = def.zakladka || a.nazwa;
    for (const l of document.querySelectorAll('.nawigacja a')) {
      if (l.dataset.ekran === zakladka) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current');
    }
    const el = $('ekran');
    el.className = 'ekran ekran-' + a.nazwa;
    try {
      const wynik = def.rysuj(el, a.parametr);
      if (wynik && wynik.catch) wynik.catch(pokazBlad);
    } catch (e) { pokazBlad(e); }
    KJ.wypelnijZdjecia(el);
    if (!def.formularz) el.scrollTop = 0;
  }
  function pokazBlad(e) {
    console.error(e);
    $('ekran').innerHTML = `<p class="pusto blad">Coś poszło nie tak: ${esc(e && e.message)}. Wróć do planu i spróbuj jeszcze raz.</p>`;
  }
  global.addEventListener('hashchange', () => { pokazEkran(); global.scrollTo(0, 0); });
  // Dotknięty push przy otwartej aplikacji: wspólny hala-push-sw.js wysyła {typ:'otworz', adres} (np. '#zlecenia') —
  // jak w UR i Panelu; bez tego KJ w tle tylko wracał na wierzch (przegląd 2026-10-07).
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data && ev.data.typ === 'otworz' && ev.data.adres) { global.focus(); location.hash = ev.data.adres; }
  });

  /* Strumień przyniósł zmianę: ekrany do czytania rysujemy od nowa, a formularze
     tylko odświeżają swoje fragmenty (odswiez) — inaczej kontrolerowi znikałby
     tekst w trakcie pisania.                                                    */
  let zaplanowane = false, zmianySlownikow = false, czekaNaFokus = false;
  /* powod: 'slowniki' (zmienił się słownik), 'wymus' (ekran sam prosi o przerysowanie, np. po zmianie filtra). */
  let wymus = false;
  // Etap 3: osłona „palec na ekranie” (wspolne/palec.js, wzór: UR) — przerysowanie spod palca podmieniało przycisk i połykało dotknięcie w rękawicy.
  const palec = global.HalaPalec.zainstaluj(() => KJ.odswiez());
  KJ.odswiez = powod => {
    if (powod === 'slowniki') zmianySlownikow = true;
    if (powod === 'wymus') wymus = true;
    if (palec.zajety()) return;                // flagi wyżej zostają — po puszczeniu rysujemy z nimi
    if (zaplanowane) return;
    zaplanowane = true;
    requestAnimationFrame(() => {
      zaplanowane = false;
      const slowniki = zmianySlownikow; zmianySlownikow = false;
      if (wymus) { wymus = false; powod = 'wymus'; }
      if (!hala.zalogowany() || !KJ.biezacy) return;
      rysujNaglowek();
      plakietkaZlecen();               // raz na klatkę, nie przy każdym zdarzeniu strumienia (jak rysujPlakietki w UR)
      const def = KJ.biezacy.def, el = $('ekran');
      // Formularz odświeżamy tylko po zmianie słowników (nowe stanowisko, wada) — każde zdarzenie z hali
      // zwijało rozwinięte „Wybierz z listy” i zamykało otwartą listę wyrobów.
      if (def.formularz) { if (slowniki && def.odswiez) def.odswiez(el, KJ.biezacy.parametr); return; }
      // Ekran, który sam wie, co podmienić (np. „Nie wysłane” czyta IndexedDB — przerysowanie przy każdym zdarzeniu migało
      // „Wczytuję…” i zwijało „Co było w zapisie”). Jak w UR (ur.js → UR.odswiez).
      if (def.odswiez) { def.odswiez(el, KJ.biezacy.parametr); return; }
      // Otwarta lista wyboru (filtr Pareto) — nie podmieniamy jej spod palca; odświeżymy po wyjściu z pola.
      const a = document.activeElement;
      if (powod !== 'wymus' && a && el.contains(a) && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName)) {
        if (!czekaNaFokus) { czekaNaFokus = true; el.addEventListener('focusout', () => { czekaNaFokus = false; KJ.odswiez(); }, { once: true }); }
        return;
      }
      // Rozwinięte sekcje („Wycofane”, „Co było w zapisie”) zostają rozwinięte po przerysowaniu.
      const rozwiniete = new Set(Array.from(el.querySelectorAll('details[open] > summary')).map(x => x.textContent.replace(/\d+/g, '#')));
      const y = global.scrollY;
      try { const w = def.rysuj(el, KJ.biezacy.parametr); if (w && w.catch) w.catch(pokazBlad); } catch (e) { pokazBlad(e); }
      for (const x of el.querySelectorAll('details > summary')) if (rozwiniete.has(x.textContent.replace(/\d+/g, '#'))) x.parentElement.open = true;
      KJ.wypelnijZdjecia(el);
      global.scrollTo(0, y);
    });
  };

  function rysujNaglowek() {
    const z = hala.zmianaTeraz();
    // D64: „Poza zmianą” jak w Liderze; w nagłówku sama ikona konta (STYL-GK §3) — imię tylko w menu na komputerze.
    $('zmiana').innerHTML = z ? `<b>${esc(z.nazwa)}</b> <span>${esc(W.godzina(z.od))}–${esc(W.godzina(z.do))}</span>` : '<span>Poza zmianą</span>';
    $('menu-kto').textContent = hala.pracownik ? hala.pracownik.nazwa : '';   // nagłówek menu na komputerze, jak w Panelu Zarządczym SP
    $('menu-rola').textContent = hala.pracownik ? global.Hala.nazwaRoliMenu(hala.pracownik, hala.kontrakt, 'kj') : '';   // 2026-11-23: rola pod imieniem, program stały
  }

  // ------------------------------------------------------------ logowanie

  function komunikatBledu(e) {
    // fetch bez sieci rzuca TypeError z angielskim tekstem przeglądarki — zamieniamy na instrukcję.
    if (!e || e instanceof TypeError || !e.kod) return 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.';
    if (e.ustawione || (e.kod === 403 && e.powod)) return e.message;   // D43: hasło ustawione / stara wersja — tekst huba
    if (e.kod === 403) return 'To konto nie ma dostępu do GK Kontrola Jakości. Zaloguj się kontem Pracownika albo Kierownika Kontroli Jakości.';
    // 400/401/429: hub mówi po polsku i co zrobić („Złe imię i nazwisko albo hasło”, pauza po złych próbach) — wprost (D24).
    return e.message || 'Nie udało się zalogować. Spróbuj jeszcze raz.';
  }

  /* Logowanie identyfikatorem i hasłem (D24, D43; od 2026-11-26 bez PIN-u). Identyfikator = kod z karty (aparat, czytnik „piszący”
     jak klawiatura) albo login. Skan tylko WPISUJE kod w pole — hasło i tak trzeba podać. Enter z czytnika
     w polu identyfikatora przenosi do pola hasła (raz na 16 godzin na tym urządzeniu) — konto.js → poleLogowania. */
  const poleSekretu = HalaKonto.poleLogowania({ hala, ident: $('identyfikator'), sekret: $('pin'), etykieta: $('pin-etykieta') });
  $('formularz-logowania').addEventListener('submit', async ev => {
    ev.preventDefault();
    const ident = $('identyfikator').value.trim().replace(/^HALA:P:/i, '');
    const pin = $('pin').value.trim();
    if (ident && !pin) { $('pin').focus(); return; }
    if (!ident) {          // STYL-GK §2: to samo zdanie co w hubie i w GK Trasy / GK Flota
      $('blad-logowania').textContent = 'Wpisz imię i nazwisko oraz hasło.'; $('blad-logowania').hidden = false;
      $('identyfikator').focus(); return;
    }
    const blad = $('blad-logowania');
    blad.hidden = true;
    for (const b of document.querySelectorAll('#formularz-logowania button')) b.disabled = true;
    const wyczysc = () => { $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez(); };
    try {
      await HalaKonto.zaloguj(hala, { identyfikator: ident, pin }, { komunikat: KJ.komunikat });
      wyczysc();
      pokazSesje();
    } catch (e) {
      // Hub przyjął logowanie, a potknęło się wczytywanie stanu — sesja jest, resztę dociągnie synchronizacja.
      if (hala.zalogowany()) { wyczysc(); pokazSesje(); return; }
      blad.textContent = komunikatBledu(e);
      blad.hidden = false;
      $('pin').value = '';
      if (e && e.powod === 'wymagane_haslo') poleSekretu.haslo();     // wpisany dawny PIN — „Logowanie PIN-em wyłączone”
      $('pin').focus();
    } finally {
      for (const b of document.querySelectorAll('#formularz-logowania button')) b.disabled = false;
    }
  });
  $('skanuj-karte').addEventListener('click', async () => {
    const t = await KJ.skanuj('Zeskanuj identyfikator', 'Albo wpisz numer karty');
    if (!t) return;
    $('identyfikator').value = t.replace(/^HALA:P:/i, '');
    poleSekretu.odswiez();
    $('pin').focus();
  });

  async function wyloguj() {
    const k = hala.stanKolejki().moje;
    if (k && !(await KJ.potwierdz('Wylogować?', `Czeka na wysłanie: ${k}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    await hala.wyloguj();
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);   // stopka menu na komputerze, jak w GK Trasy
  /* „Moje konto” (ikona osoby w nagłówku, STYL-GK §3): wspólne okno z ../wspolne/konto.js — imię i nazwisko, Wygląd, Zmień hasło,
     dane w tym urządzeniu, wersja, Wyloguj. Wcześniej goły „Wyloguj” w nagłówku, a Motyw pod „Więcej”. */
  /* D64: powiadomienia w Moim koncie — to samo miejsce co w Panelu, Liderze i UR (wcześniej „Więcej”). */
  $('konto').addEventListener('click', () => global.HalaKonto.mojeKonto(hala, {
    aplikacja: 'kj', komunikat: (t, r) => KJ.komunikat(t, r), wyloguj, odrzucone: () => KJ.idz('odrzucone'), instrukcja: 'instrukcja.html',
    dodatki: el => global.HalaKonto.powiadomienia(el, hala, {
      opis: 'Zlecenia od kierownika i alerty jakości — także przy zamkniętej aplikacji.', komunikat: (t, r) => KJ.komunikat(t, r) }) }));

  function pokazSesje() {
    const z = hala.zalogowany();
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    document.body.classList.toggle('kierownik-kj', z && KJ.kierownikKJ());
    rysujPasek();
    if (z) { rysujNaglowek(); pokazEkran(); } else if (global.matchMedia && global.matchMedia('(pointer: fine)').matches) { setTimeout(() => $('identyfikator').focus(), 0); }   // na telefonie fokus = klawiatura zasłania pół ekranu
  }

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  let kolejka = { oczekuje: 0, moje: 0, odrzucone: 0 };
  const START = Date.now(), LASKA_MS = 5000;

  function rysujPasek() {
    const p = hala.polaczenie, pasek = $('pasek');
    // Tuż po otwarciu strumień dopiero się łączy — bez okresu łaski każde odświeżenie mignęłoby „Brak sieci”.
    const laska = Date.now() - START < LASKA_MS && p.online && !p.blad;
    // D64: wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia); tylko zapisy zalogowanej osoby (moje).
    const w = global.Hala.pasekPolaczenia({ zalogowany: hala.zalogowany(), polaczenie: p, kolejka, laska,
                                            komputer: !global.matchMedia('(max-width: 820px)').matches, zadzwon: 'do kierownika Kontroli Jakości' });
    pasek.className = 'hala-polaczenie ' + w.klasa;
    pasek.textContent = w.tekst;
    pasek.disabled = !(kolejka.odrzucone || kolejka.plikiOdrzucone);
  }
  $('pasek').addEventListener('click', () => { if (kolejka.odrzucone || kolejka.plikiOdrzucone) KJ.idz('odrzucone'); });

  // „Nie wysłane” = zapisy odrzucone przez serwer (na ekranie nie „hub” — tak mówią ludzie): nic nie znika samo — człowiek czyta powód i decyduje (KONTRAKT §5.2).
  KJ.ekran('odrzucone', {
    zakladka: 'wiecej',
    async rysuj(el) {
      el.innerHTML = '<h1>Nie wysłane</h1><div class="lista" id="lista-odrzuconych"><p class="pusto">Wczytuję…</p></div>';
      const lista = await hala.odrzucone();
      const zdjecia = await hala.odrzuconePliki();
      $('lista-odrzuconych').innerHTML = (lista.map(o => `
        <article class="karta">
          <div><b>${esc(opisTypu(o.zd.typ))}</b> <span class="slaby">${esc(W.kiedy(o.zd.czas, hala.teraz()))}</span></div>
          <p class="blad">${esc(o.powod)}</p>
          <details><summary>Co było w zapisie</summary><pre>${esc(JSON.stringify(o.zd.dane, null, 1))}</pre></details>
          ${global.HalaKolejkaUI.przyciskPonow(o.id)} <button type="button" data-usun-odrzucone="${esc(o.id)}">Usuń z listy</button>
        </article>`).join('') + global.HalaKolejkaUI.zdjeciaHtml(zdjecia)) || '<p class="pusto ok">Wszystko wysłane</p>';
    },
    odswiez() { /* lista czyta IndexedDB — przerysowanie na każde zdarzenie migałoby (jak w UR); po akcji pokazEkran() */ },
  });
  // „Spróbuj ponownie” przy zapisie i zdjęciu (etap 3) — wspólny kolejka-ui.js; po akcji lista czyta IndexedDB od nowa.
  global.HalaKolejkaUI.podlacz(document, hala, { odswiez: () => pokazEkran(), komunikat: (t, r) => KJ.komunikat(t, r === 'ok' ? 'ok' : 'alarm') });
  document.addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('[data-usun-odrzucone]');
    if (!b) return;
    if (!(await KJ.potwierdz('Usunąć z listy?', 'Ten zapis nie trafił na serwer. Po usunięciu trzeba go wprowadzić jeszcze raz.', 'Usuń'))) return;
    await hala.usunOdrzucone(b.dataset.usunOdrzucone);
    pokazEkran();
  });

  function opisTypu(typ) {
    const spec = hala.kontrakt && hala.kontrakt.zdarzenia[typ];
    return (spec && spec.opis) ? spec.opis.split(/[.—(]/)[0].trim() : typ;
  }


  // ------------------------------------------------------------ „Więcej”

  // Etap 6a: awarie i nieprawidłowości zgłoszone przez tę osobę, ze statusem (wspolne/dzialania.js); w menu podświetla „Więcej”.
  KJ.ekran('zgloszenia', { zakladka: 'wiecej', rysuj: el => global.HalaDzialania.mojeZgloszenia(el, hala) });

  // D98: terminowość i liczba zleceń tej osoby (wspolne/wyniki.js — ten sam ekran w Liderze i UR; w Panelu pełny raport).
  KJ.ekran('wyniki', { zakladka: 'wiecej', rysuj: el => global.HalaWyniki.rysuj(el, hala, { tryb: 'moje', klucz: 'kj-wyniki', tytul: 'Moje wyniki' }) });

  /* Urlopy zespołu (właściciel 2026-11-26): kierownik KJ i Menedżer wpisują urlopy tutaj — ten sam ekran co Panel → Administracja → Urlopy
     (wspolne/klient/urlopy.js). Komu wolno wpisać, pilnuje hub (R5); bez uprawnień ekran tylko to mówi. */
  KJ.ekran('urlopy', {
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.Hala.mozeUrlopyZespolu(hala.pracownik)) { el.innerHTML = '<h1>Urlopy zespołu</h1><p class="pusto">Urlopy zespołu wpisuje Kierownik Kontroli Jakości, Kierownik zakładu albo Menedżer.</p>'; return; }
      // wspolne/urlopy.js (26.11) może nie dojść przy pierwszym starcie po wydaniu (stara kopia strony).
      if (!global.HalaUrlopy) { el.innerHTML = '<p class="slaby">Odśwież aplikację, żeby zobaczyć urlopy zespołu.</p>'; return; }
      global.HalaUrlopy.rysuj(el, hala, { tytul: 'Urlopy zespołu', komunikat: (t, r) => KJ.komunikat(t, r === 'ok' ? 'ok' : 'alarm'),
                                         potwierdz: (t, tr, tak) => KJ.potwierdz(t, tr, tak), komunikatBledu, odswiez: () => pokazEkran() });
    },
  });

  // STYL-GK §8: dolny pasek telefonu ma najwyżej 4 ekrany + Więcej, więc Reklamacje (menu `.w-wiecej`) są na telefonie tutaj;
  // adres #reklamacje i powiadomienia nic nie zmieniają — ekran ten sam, tylko podświetla „Więcej” (hala.css → :has).
  KJ.ekran('wiecej', {
    rysuj(el) {
      el.innerHTML = `<h1>Więcej</h1>
        <nav class="menu">
          <a class="przycisk" href="#proba">Próba</a>
          <a class="przycisk" href="#reklamacje">Reklamacje</a>
          <a class="przycisk" href="#pareto">Pareto wad</a>
          <a class="przycisk" href="#partie">Partie brakowe</a>
          <a class="przycisk" href="#katalog">${KJ.kierownikKJ() ? 'Katalog, wyroby, plan' : 'Katalog wad'}</a>
          ${global.Hala.mozeUrlopyZespolu(hala.pracownik) ? '<a class="przycisk" href="#urlopy">Urlopy zespołu</a>' : ''}
          ${global.Hala.skrotyDoPanelu(hala.pracownik).map(s => `<a class="przycisk" href="${esc(s.adres)}">${esc(s.tekst)}</a>`).join('')}
          <a class="przycisk" href="#zgloszenia">Moje zgłoszenia</a>
          <a class="przycisk" href="#wyniki">Moje wyniki</a>
          <a class="przycisk" href="#odrzucone">Nie wysłane${kolejka.odrzucone ? ` (${kolejka.odrzucone})` : ''}</a>
        </nav>
        <p class="slaby">Powiadomienia, dźwięki, wersja i wylogowanie — w Moim koncie (ikona osoby u góry).</p>`;
    },
  });

  // ------------------------------------------------------------ start

  hala.na('zmiana', () => KJ.odswiez());
  // Plakietka przy „Zlecenia” (D64; wcześniej przy „Plan”): ile zleceń od kierownika czeka na KJ.
  const plakietkaZlecen = () => { const e = document.getElementById('licznik-zlecen'); const n = global.HalaZlecenia.doZrobienia(hala, { dzial: 'kj' });
    e.hidden = !n; e.textContent = n > 99 ? '99+' : String(n); };
  hala.na('sesja', plakietkaZlecen);     // po zmianach z hali liczy ją KJ.odswiez (raz na klatkę)
  hala.na('slowniki', () => KJ.odswiez('slowniki'));
  hala.na('sesja', pokazSesje);
  hala.na('polaczenie', rysujPasek);
  /* „Nie wysłane” nie przerysowuje się przy każdym zdarzeniu (czyta IndexedDB) — ale nowe odrzucenie, „Spróbuj ponownie” z innego
     miejsca albo opróżniona kolejka zmieniają listę: wtedy (tylko przy zmianie liczby odrzuconych) czytamy ją od nowa. */
  hala.na('kolejka', k => {
    const zmiana = (k.odrzucone || 0) !== (kolejka.odrzucone || 0) || (k.plikiOdrzucone || 0) !== (kolejka.plikiOdrzucone || 0);
    kolejka = k; rysujPasek();
    if (zmiana && hala.zalogowany() && KJ.biezacy && KJ.biezacy.nazwa === 'odrzucone') pokazEkran();
  });
  hala.na('odrzucone', ({ powod }) => KJ.komunikat(`Serwer nie przyjął zapisu: ${powod}`, 'alarm'));
  /* Konflikt = ktoś (inny telefon) zmienił to wcześniej. Zapis jest w historii, stan się nie zmienił —
     mówimy to po ludzku, a techniczny powód huba zostaje w konsoli. */
  hala.na('konflikt', ({ zdarzenie, uwaga }) => {
    console.warn('konflikt', zdarzenie && zdarzenie.typ, uwaga);
    KJ.komunikat('Ktoś zmienił to wcześniej na innym telefonie. Twój zapis jest w historii, ale stan się nie zmienił — sprawdź, co jest teraz.', 'uwaga');
  });

  document.addEventListener('DOMContentLoaded', async () => {
    // Tryb prywatny, pełna pamięć albo zablokowana IndexedDB: bez tego zostawał pusty ekran (logowanie i aplikacja schowane) — jak w GK Produkcja.
    try {
      await hala.start();
    } catch (e) {
      document.body.innerHTML = `<p class="blad" style="padding:20px">Telefon nie otworzył pamięci aplikacji (${esc(e && e.message)}).
        Wyjdź z trybu prywatnego przeglądarki albo zwolnij miejsce i otwórz aplikację ponownie.</p>`;
      return;
    }
    pokazSesje();
    // D64: pasek „Dźwięk powiadomień wyłączony — dotknij” jak w UR i Liderze (HalaDzwieki.pasek).
    if (global.HalaDzwieki) global.HalaDzwieki.pasek(hala);
    global.HalaNaglowek.zamontuj(hala, { zrodla: () => [
      ...global.HalaZlecenia.wierszeDla(hala, { dzial: 'kj' }).map(z => ({ grupa: 'Zlecenia', tytul: `${z.numer} · ${z.tytul}`,
        opis: [z.maszyna, z.dlaKogo, z.zlecil].filter(Boolean).join(' · '), znacznik: z.etykieta, szukaj: z.opis,
        otworz: () => { KJ.idz('zlecenia'); global.HalaNaglowek.zaznacz(z.id); } })),
      ...W.listaAlertow({ alerty: hala.obiekty('alert'), slowniki: hala.slowniki, pracownicy: hala.pracownicy, teraz: hala.teraz() })
        .map(a => ({ grupa: 'Alerty', tytul: `${a.numer} · ${a.tytul}`, znacznik: a.etykieta, otworz: () => KJ.idz('alerty') })),
      ...W.listaReklamacji({ reklamacje: hala.obiekty('reklamacja'), slowniki: hala.slowniki, pracownicy: hala.pracownicy })
        .map(r => ({ grupa: 'Reklamacje', tytul: `${r.numer} · ${r.wyrobNazwa || r.wyrob}`, opis: [r.klient, r.liniaNazwa].filter(Boolean).join(' · '),
          znacznik: r.etykieta, otworz: () => KJ.idz('reklamacje') })),
    ], podpowiedz: 'Wpisz numer, tytuł, wyrób, klienta albo osobę.', znak: 'numer, tytuł, wyrób, klient' });
    setTimeout(rysujPasek, LASKA_MS + 500);
    // Zegar zmiany i kolory planu zmieniają się z upływem czasu, nie tylko po zdarzeniu.
    setInterval(() => { rysujNaglowek(); if (KJ.biezacy && !KJ.biezacy.def.formularz) KJ.odswiez(); }, 60000);
    // Nowa wersja: odświeża sama, ale nie przy otwartym oknie ani formularzu (aktualizacja.js).
    global.HalaAktualizacja.pilnuj({ komunikat: KJ.komunikat, zajety: () => !!(KJ.biezacy && KJ.biezacy.def.formularz) });
  });
})(window);
