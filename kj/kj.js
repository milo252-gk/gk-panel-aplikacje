/* Aplikacja Kontroli Jakości — rdzeń: logowanie, pasek połączenia, nawigacja,
   wspólne klocki ekranów (liczniki ±, zdjęcia, okna, komunikaty).

   Całą łączność, pracę bez sieci i pamięć w telefonie daje hala.js. Tu jest
   tylko: zaloguj → słuchaj zmian → narysuj ekran z adresu (#plan, #alert/<id>…).
   Co pokazać, liczy widok.js (KJWidok). Ekrany rejestrują się w KJ.ekrany
   z osobnych plików (alerty.js, proba.js, reklamacje.js, analiza.js, katalog.js),
   a start rusza po ich wczytaniu (DOMContentLoaded).                            */

(function (global) {
  'use strict';

  /* Komunikat, zdjęcia, „Nie wysłane”, pasek połączenia, skaner i nagłówek są we wspólnym ../wspolne/rdzen.js (HalaRdzen,
     etap 2 nocy 30.11/1.12 — ten sam kod co w UR). Service worker kładzie pliki do pamięci przez Promise.allSettled, więc
     telefon może go nie mieć (pobranie nie udało się przy aktualizacji). Wtedy zamiast pustego ekranu mówimy, co zrobić. */
  if (!global.HalaRdzen) {
    console.error('GK Kontrola Jakości: brak ../wspolne/rdzen.js (HalaRdzen) — aplikacja nie wystartuje bez niego.');
    const pokaz = () => {
      document.body.innerHTML = `<p class="blad" style="padding:20px">Aplikacja nie wczytała się do końca — w telefonie brakuje części nowej wersji.
        Odśwież aplikację, gdy będzie internet.</p><p style="padding:0 20px"><button type="button" class="glowny" id="odswiez-aplikacje">Odśwież</button></p>`;
      document.getElementById('odswiez-aplikacje').addEventListener('click', () => location.reload());
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pokaz); else pokaz();
    return;
  }
  const Rdzen = global.HalaRdzen;

  const W = global.KJWidok;
  const $ = id => document.getElementById(id);
  const esc = Rdzen.esc;

  const hala = global.Hala.utworz({ aplikacja: 'kj', typy: ['proba', 'partia', 'alert', 'reklamacja', 'zlecenie', 'awaria', 'zgloszenie'], dni: 30 });

  const KJ = global.KJ = { hala, W, $, esc, ekrany: {}, biezacy: null,
    ik: Rdzen.ik };   // ikona liniowa z gk-ikony.js w <span class="ik">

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

  /* rodzaj: ok (zielony) | alarm (czerwony) | uwaga (żółty) | bez rodzaju — ciemny, informacja; alarm i blad wiszą 7 s (D64).
     Kod we wspólnym rdzen.js (HalaRdzen.komunikat), wygląd w hala.css. */
  KJ.komunikat = Rdzen.komunikat();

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

  /* Zdjęcie jednym dotknięciem (aparat → zmniejszenie → kolejka plików w telefonie; zwraca id pliku albo null), miniatury
     (<img data-plik="id"> dostaje adres po odczycie — KJ.wypelnijZdjecia(kontener) po każdym narysowaniu) i podgląd na cały
     ekran: wspólny rdzen.js (HalaRdzen.zdjecia). Słuchacze pola plik-zdjecia i podglądu rejestrują się tutaj, w tym samym
     miejscu co wcześniej — kolejność słuchaczy kliknięć dokumentu bez zmian. */
  const zdjeciaRdzen = Rdzen.zdjecia({ hala, komunikat: (t, r) => KJ.komunikat(t, r), okno: o => KJ.okno(o), ik: (n, r) => KJ.ik(n, r) });
  KJ.zrobZdjecie = zdjeciaRdzen.zrobZdjecie;
  KJ.miniatury = zdjeciaRdzen.miniatury;
  KJ.wypelnijZdjecia = zdjeciaRdzen.wypelnijZdjecia;
  // Dotknięcie miniatury = zdjęcie na cały ekran.
  zdjeciaRdzen.sluchajPodgladu('figure.miniatura img, .zdjecie-duze img');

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

  // HalaSkaner sprawdzany przy każdym skanie (rdzen.js, HalaRdzen.skanuj): bez niego „Brak skanera. Odśwież aplikację.”
  KJ.skanuj = Rdzen.skanuj({ komunikat: (t, r) => KJ.komunikat(t, r) });

  // ------------------------------------------------------------ nawigacja

  KJ.ekran = (nazwa, def) => { KJ.ekrany[nazwa] = def; };
  // Zlecenia od kierownika (Panel → dział „kj”): stała zakładka Zlecenia (D64, jak Lider i UR); do zrobienia stoją też
  // na górze Planu (UI etap 2, proba.js). Adres „#zlecenia” (push z huba) otwiera zakładkę.
  /* Przyjęcie checklisty działu „kj” (zgłoszenie właściciela 2026-11-26: jak w Magazynie, także jako kierownik) — przycisk „Przyjmuję zlecenia” na
     karcie checklisty w Zleceniach (to samo zdarzenie zlecenie.przyjete co „Przyjmuję” zwykłego zlecenia); tylko nieprzyjęta checklista tego działu bez cudzego wykonawcy. */
  const przyjmijChecklisty = z => {
    const o = hala.obiekt('zlecenie', z.id), d = (o && o.dane) || {}, role = (hala.pracownik && hala.pracownik.role) || [];
    return !!o && d.dzial === 'kj' && !d.przyjal && role.some(r => ['kontroler', 'kierownik_kj'].includes(r))
      && !(d.wykonawca && d.wykonawca !== (hala.pracownik || {}).id);
  };
  /* Pulpit (właściciel 2026-11-27, P2): kafelki liczb jak w GK Utrzymanie Ruchu — co czeka na Kontrolę Jakości teraz. Kafelek GK (blok
     GK-KAFELKI w hala.css, 2026-12-07): link do listy = <a class="gk-kafelek-cel">, obok „i” z definicją (przycisk nie może leżeć w linku). */
  /* Właściciel 21.12: na końcu Pulpitu blok „Zadania na tę zmianę” ze zwykłymi zadaniami działu (HalaZlecenia, naPulpicie) — jak na Pulpicie
     Zakładu. Jeden stały element: Pulpit przerysowuje się przy każdej zmianie, a otwarty w bloku formularz „Zrobione” musi przetrwać. */
  const blokNaZmiane = document.createElement('div');
  blokNaZmiane.className = 'pulpit-na-zmiane';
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
      // Decyzja właściciela 10.12: kafelek „Moje zadania w terminie” (wyniki.js → kafelekMoich) — zawsze, także gdy nic nie czeka; dotknięcie
      // otwiera Moje wyniki. Po pobraniu z serwera przerysowuje Pulpit, tylko gdy nadal jest na ekranie.
      const moje = global.HalaWyniki ? global.HalaWyniki.kafelekMoich(hala, { adres: '#wyniki', powtorz: () => { if (KJ.biezacy && KJ.biezacy.nazwa === 'pulpit') pokazEkran(); } }) : '';
      // Właściciel 19.12: Pulpit bez widocznego nagłówka, jak u Lidera, Magazynu i Zarządu (Pulpit podświetlony na pasku); tytuł dla czytnika ekranu zostaje.
      el.innerHTML = `<h1 class="dla-czytnika">Pulpit</h1>` + (p.spokoj ? `<p class="spokoj pusto ok">${KJ.ik('haczyk', 18)}Wszystko w porządku — nic nie czeka</p>${moje ? `<div class="gk-kafelki hala-kafelki pulpit-kafelki">${moje}</div>` : ''}`
        : `<div class="gk-kafelki hala-kafelki pulpit-kafelki">${p.kafelki.map(x => `<div class="gk-kafelek${x.klasa ? ' ' + esc(x.klasa) : ''}" data-kafel="${esc(x.kod)}" title="${esc(global.HalaMiary.title(x.info))}"><a class="gk-kafelek-cel" href="${esc(x.adres)}"><span class="etykieta">${esc(x.etykieta)}</span><b>${x.liczba}</b></a>${global.HalaMiary.przycisk(x.info)}</div>`).join('')}${moje}</div>`);
      el.append(blokNaZmiane);
      global.HalaZlecenia.rysuj(blokNaZmiane, hala, { dzial: 'kj', komunikat: t => KJ.komunikat(t, 'ok'), przyjmijChecklisty, naPulpicie: true });
      global.HalaMiary.podlacz(el);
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

  // Zmiana w nagłówku („Poza zmianą” jak w Liderze), osoba i rola w menu na komputerze — rdzen.js (HalaRdzen.naglowek).
  const rysujNaglowek = Rdzen.naglowek({ hala, godzina: g => W.godzina(g), aplikacja: 'kj' });

  // ------------------------------------------------------------ logowanie

  function komunikatBledu(e) {
    // fetch bez sieci rzuca TypeError z angielskim tekstem przeglądarki — zamieniamy na instrukcję.
    if (!e || e instanceof TypeError || !e.kod) return 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.';
    if (e.ustawione || (e.kod === 403 && e.powod)) return e.message;   // D43: hasło ustawione / stara wersja — tekst huba
    if (e.kod === 403) return 'To konto nie ma dostępu do modułu Kontrola Jakości (GK Produkcja). Zaloguj się kontem Pracownika albo Kierownika Kontroli Jakości.';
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
  // 21.12 (właściciel): logowanie tylko imieniem i nazwiskiem i hasłem — bez przycisku skanu karty aparatem.

  async function wyloguj() {
    const k = hala.stanKolejki().moje;
    if (k && !(await KJ.potwierdz('Wylogować?', `Czeka na wysłanie: ${k}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    await hala.wyloguj();
    /* Następna osoba na wspólnym telefonie zaczyna od ekranu startowego, nie od Ustawień, z których zwykle się wylogowuje
       (recenzja 11.12, B2): adres bez #… — pokazEkran czyta go po zalogowaniu. */
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);   // stopka menu na komputerze, jak w GK Trasy
  /* „Personalizacja” w nagłówku (właściciel 10.12; wspólne okno z ../wspolne/konto.js, wygląd zapisany na koncie). Konto (Zmień hasło,
     Wyloguj) — Więcej → Ustawienia → Moje konto; „Czeka na wysłanie” — żółty pasek pod nagłówkiem; powiadomienia — okno dzwonka. */
  global.HalaKonto.przyciskPersonalizacji($('konto'), hala, { aplikacja: 'kj', komunikat: (t, r) => KJ.komunikat(t, r), wyloguj });
  global.HalaKonto.pilnujWygladu(hala);
  global.HalaKonto.pasekCzeka(hala, { komunikat: (t, r) => KJ.komunikat(t, r) });    // 14.12: bez „Nie wysłane: N”
  global.HalaKonto.stopkaMenu(hala, { aplikacja: 'kj', instrukcja: 'instrukcja.html', wyloguj });

  function pokazSesje() {
    const z = hala.zalogowany();
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    document.body.classList.toggle('kierownik-kj', z && KJ.kierownikKJ());
    // 21.12 (właściciel): „Próba” w menu tylko dla tych, którzy mogą ją zapisać — Prezes (podgląd) jej nie widzi (powłoka pomija ukryte).
    const menuProby = document.querySelector('.hala-menu [data-ekran="proba"]');
    if (menuProby) menuProby.hidden = z && !KJ.mozna('proba.zarejestrowana');
    rysujPasek();
    if (z) { rysujNaglowek(); pokazEkran(); } else if (global.matchMedia && global.matchMedia('(pointer: fine)').matches) { setTimeout(() => $('identyfikator').focus(), 0); }   // na telefonie fokus = klawiatura zasłania pół ekranu
  }

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  /* Pasek połączenia: rdzen.js (HalaRdzen.pasek) — wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia), tylko zapisy zalogowanej
     osoby, 5 s łaski po otwarciu (bez niej każde odświeżenie mignęłoby „Brak sieci”). Fabryka woła się tutaj, przy wczytaniu
     skryptu jak dawniej: od tej chwili liczy się okres łaski i tu rejestruje się kliknięcie (lista „Nie wysłane”). */
  const pasekPolaczenia = Rdzen.pasek({ hala, zadzwon: 'do kierownika Kontroli Jakości', idz: a => KJ.idz(a) });
  const rysujPasek = pasekPolaczenia.rysuj;
  const LASKA_MS = pasekPolaczenia.LASKA_MS;

  /* „Nie wysłane” = zapisy odrzucone przez serwer: nic nie znika samo — człowiek czyta powód i decyduje (KONTRAKT §5.2).
     Ekran, „Spróbuj ponownie” (kolejka-ui.js) i „Usuń z listy” (pyta zwykłym „Usuń”) — rdzen.js (HalaRdzen.ekranOdrzucone). */
  /* Przegląd graficzny 2026-12-06 (U7): podekrany „Więcej” rysowane kodem wspólnym (Moje zgłoszenia, Moje wyniki, Urlopy zespołu,
     Nie wysłane) dostają ten sam link powrotu co własne podekrany. Kod wspólny rysuje do środka (.ekran-tresc, display: contents)
     i nie wie o linku — link i środek zakłada się raz i zostają przy kolejnych rysowaniach. */
  // wstecz — dokąd prowadzi link powrotu: [adres, napis] (Urlopy zespołu leżą od 11.12 w Ustawieniach → powrót do Ustawień).
  const zPowrotem = (def, wstecz = ['wiecej', 'Więcej']) => ({ ...def, rysuj(el, parametr) {
    let tresc = el.querySelector(':scope > .ekran-tresc');
    // #ekran jest wspólny dla wszystkich ekranów: po przejściu z podekranu „Więcej” na podekran Ustawień (11.12) zostałby stary link
    // powrotu — rysujemy szkielet od nowa, gdy link prowadzi gdzie indziej.
    const powrot = el.querySelector(':scope > a.wstecz');
    if (tresc && (!powrot || powrot.getAttribute('href') !== '#' + wstecz[0])) tresc = null;
    // Bez „z-wiecej” (recenzja 7.12, nr 18): te ekrany nie mają własnej pozycji w menu komputera, więc powrót do „Więcej” zostaje też od 821 px.
    if (!tresc) { el.innerHTML = `<a class="wstecz" href="#${wstecz[0]}">${KJ.ik('szewron-lewo', 18)}${wstecz[1]}</a><div class="ekran-tresc"></div>`; tresc = el.lastElementChild; }
    return def.rysuj(tresc, parametr);
  } });
  KJ.ekran('odrzucone', zPowrotem(Rdzen.ekranOdrzucone({ hala, kiedy: (c, t) => W.kiedy(c, t), potwierdz: (t, tr, tak) => KJ.potwierdz(t, tr, tak), kolejka: () => pasekPolaczenia.kolejka(),
                                               pokazEkran: () => pokazEkran(), komunikat: (t, r) => KJ.komunikat(t, r) })));


  // ------------------------------------------------------------ „Więcej”

  // Etap 6a: awarie i nieprawidłowości zgłoszone przez tę osobę, ze statusem (wspolne/dzialania.js); w menu podświetla „Więcej”.
  KJ.ekran('zgloszenia', zPowrotem({ zakladka: 'wiecej', rysuj: el => global.HalaDzialania.mojeZgloszenia(el, hala) }));

  // D98: terminowość i liczba zleceń tej osoby (wspolne/wyniki.js — ten sam ekran w Liderze i UR; w Panelu pełny raport).
  // Właściciel 19.12: KPI — moje i zespołu, pozycja paska (dawne „Moje wyniki” w Więcej).
  KJ.ekran('wyniki', { rysuj: el => global.HalaWyniki.rysuj(el, hala, { tryb: 'moje', klucz: 'kj-wyniki', tytul: 'KPI' }) });

  /* Urlopy zespołu (właściciel 2026-11-26): kierownik KJ i Menedżer wpisują urlopy tutaj — ten sam ekran co Panel → Administracja → Urlopy
     (wspolne/klient/urlopy.js). Komu wolno wpisać, pilnuje hub (R5); bez uprawnień ekran tylko to mówi. */
  KJ.ekran('urlopy', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.Hala.mozeUrlopyZespolu(hala.pracownik)) { el.innerHTML = '<h1>Urlopy zespołu</h1><p class="pusto">Urlopy zespołu wpisuje Kierownik Kontroli Jakości, Kierownik zakładu albo Menedżer.</p>'; return; }
      // wspolne/urlopy.js (26.11) może nie dojść przy pierwszym starcie po wydaniu (stara kopia strony).
      if (!global.HalaUrlopy) { el.innerHTML = '<p class="slaby">Odśwież aplikację, żeby zobaczyć urlopy zespołu.</p>'; return; }
      global.HalaUrlopy.rysuj(el, hala, { tytul: 'Urlopy zespołu', komunikat: (t, r) => KJ.komunikat(t, r === 'ok' ? 'ok' : 'alarm'),
                                         potwierdz: (t, tr, tak) => KJ.potwierdz(t, tr, tak), komunikatBledu, odswiez: () => pokazEkran() });
    },
  }, ['ustawienia', 'Ustawienia']));

  /* Ustawienia (decyzja właściciela 10.12, pkt 5 — jak Ustawienia w Panelu): Moje konto (kto, zapisy czekające, Zmień hasło, Wyloguj);
     Ludzie — „Urlopy zespołu” (Kierownik Kontroli Jakości, Kierownik zakładu, Menedżer); Zakład — „Katalog, wyroby, plan” (kierownik KJ
     i Menedżer — edycja katalogu wad, wyrobów i planu próbkowania; kontroler ogląda Katalog wad w „Więcej”) i skrót do Ustawień Panelu (Menedżer). */
  KJ.ekran('ustawienia', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      global.HalaKonto.ekranUstawien(el, hala, { aplikacja: 'kj', kody: true, komunikat: (t, r) => KJ.komunikat(t, r), wyloguj,
        konto: global.HalaKonto.ekranKonta ? { adres: '#konto' } : null,   // 22.12: wiersz „Moje konto” ze strzałką (stara kopia konto.js — dawna karta)
        grupy: [
          { tytul: 'Ludzie', pozycje: global.Hala.mozeUrlopyZespolu(hala.pracownik) ? [{ tekst: 'Urlopy zespołu', ikona: 'urlop', adres: '#urlopy' }] : [] },
          { tytul: 'Więcej ustawień', pozycje: [...(KJ.kierownikKJ() ? [{ tekst: W.tytulKatalogu(true), ikona: 'dane', adres: '#katalog' }] : []),
            ...global.Hala.skrotyDoPanelu(hala.pracownik).map(s => ({ tekst: s.tekst, ikona: s.ikona || 'ustawienia', adres: s.adres }))] },
        ] });
    },
  }));
  /* Moje konto (22.12, właściciel: wiersz „Moje konto” ze strzałką wszędzie — jak Zakład i Strefa): osobny ekran z powrotem „Ustawienia” (powrót);
     z Ustawień powrót do „Więcej” jak dotąd — bez dwóch linków powrotu naraz. */
  KJ.ekran('konto', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.HalaKonto.ekranKonta) { KJ.idz('ustawienia'); return; }
      global.HalaKonto.ekranKonta(el, hala, { aplikacja: 'kj', komunikat: (t, r) => KJ.komunikat(t, r), wyloguj });
    },
  }, ['ustawienia', 'Ustawienia']));

  // 21.12 (właściciel, „wszędzie jak w Strefie”: Pulpit + 3 + Więcej): KPI (menu `.w-wiecej`) na telefonie jest tu, na górze listy.
  // STYL-GK §8: dolny pasek telefonu ma najwyżej 4 ekrany + Więcej, więc Reklamacje (menu `.w-wiecej`) są na telefonie tutaj;
  // adres #reklamacje i powiadomienia nic nie zmieniają — ekran ten sam, tylko podświetla „Więcej” (hala.css → :has).
  // Przegląd Panelu GK 15.12 (B4, jak UR): Próba i Reklamacje są w „Więcej” tylko na telefonie (.tylko-telefon) — na komputerze stoją w menu bocznym.
  /* K-H10 (wybór właściciela 2026-12-07): każda pozycja „Więcej” ma małą ikonę z lewej — te same ikony dla tych samych pozycji co w
     GK Produkcja i GK Utrzymanie Ruchu (Moje zgłoszenia, Moje wyniki, Nie wysłane, Ustawienia), a Próba i Reklamacje te same
     co w menu. Ikonę dokładamy po narysowaniu wg adresu pozycji (część po #), więc sama lista zostaje listą zwykłych linków. */
  const IKONY_WIECEJ = { plan: 'plan', proba: 'proba', reklamacje: 'reklamacje', pareto: 'kpi', partie: 'paczka', katalog: 'dane',
                         zgloszenia: 'awaria', wyniki: 'trend', odrzucone: 'poczta', ustawienia: 'ustawienia' };
  KJ.ekran('wiecej', {
    rysuj(el) {
      el.innerHTML = `<h1>Więcej</h1>
        <nav class="menu">
          <a class="przycisk tylko-telefon" href="#wyniki" data-kpi>KPI</a>
          ${W.pozycjeMenuWWiecej(document.documentElement.classList.contains('gk-powloka-menu'), KJ.mozna('proba.zarejestrowana')).map(([a, t]) => `<a class="przycisk tylko-telefon" href="#${a}">${t}</a>`).join('')}
          <a class="przycisk" href="#pareto">Najczęstsze wady</a>
          <a class="przycisk" href="#partie">Partie brakowe</a>
          ${KJ.kierownikKJ() ? '' : `<a class="przycisk" href="#katalog">${esc(W.tytulKatalogu(false))}</a>`}
          <a class="przycisk" href="#zgloszenia">Moje zgłoszenia</a>
          <a class="przycisk" href="#ustawienia">Ustawienia</a>
        </nav>
        <div data-stopka></div>`;
      for (const a of el.querySelectorAll('.menu .przycisk')) a.insertAdjacentHTML('afterbegin', KJ.ik(a.hasAttribute('data-kpi') ? 'licznik' : (IKONY_WIECEJ[(a.getAttribute('href') || '').split('#')[1]] || 'wiecej'), 20));
      // 2026-12-10: Kody QR aplikacji, Instrukcja i wersja (dawniej w koncie) — na dole „Więcej”; od przeglądu spójności 10.12 jako zwykłe
      // pozycje listy (z własnymi ikonami — dlatego po pętli ikon), pod listą sama wersja.
      global.HalaKonto.stopkaWiecej(el.querySelector('[data-stopka]'), hala, { lista: el.querySelector('.menu'), aplikacja: 'kj', instrukcja: 'instrukcja.html', kody: true });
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
    const zmiana = pasekPolaczenia.ustawKolejke(k);      // zapisuje stan kolejki i rysuje pasek; true = inna liczba odrzuconych
    if (zmiana && hala.zalogowany() && KJ.biezacy && KJ.biezacy.nazwa === 'odrzucone') pokazEkran();
  });
  // Właściciel 2026-12-14: tylko autor na swoim telefonie, jeden krótki dymek bez powodu i bez licznika.
  hala.na('odrzucone', e => { if (hala.mojZapis(e)) KJ.komunikat(Hala.ZAPIS_NIE_WSZEDL, 'alarm'); });
  /* Konflikt = ktoś (inny telefon) zmienił to wcześniej. Zapis jest w historii, stan się nie zmienił —
     mówimy to po ludzku, a techniczny powód huba zostaje w konsoli. */
  hala.na('konflikt', ({ zdarzenie, uwaga, autor, przekaz }) => {
    console.warn('konflikt', zdarzenie && zdarzenie.typ, uwaga);
    if (!hala.mojZapis({ autor, przekaz })) return;          // 14.12: tylko autor na swoim telefonie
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
    // Wygląd z konta przy sesji przywróconej z pamięci (wtedy nie ma zdarzenia „sesja”, które łapie HalaKonto.pilnujWygladu).
    global.HalaKonto.synchronizujWyglad(hala);   // bez zalogowania: wygląd urządzenia (recenzja 11.12, R2)
    // Pływający „Skanuj QR” (D56, HalaDzialania.przyciskSkanu) powstaje przed hala.start(), gdy sesji jeszcze nie ma, i chowa się;
    // sesja przywrócona z pamięci nie wysyła zdarzenia „sesja”, więc po ponownym otwarciu aplikacji przycisk zostawał schowany
    // do wylogowania i zalogowania (przegląd hali 2026-12-05). Pokazujemy go według stanu po starcie.
    const fabSkanu = document.getElementById('hala-skan-fab');
    if (fabSkanu) fabSkanu.hidden = !hala.zalogowany();
    // R-5 (2026-12-07): bez paska dźwięku — stan dźwięku mówi dzwonek w nagłówku (HalaNaglowek).
    global.HalaNaglowek.zamontuj(hala, { zrodla: () => [
      ...global.HalaZlecenia.wierszeDla(hala, { dzial: 'kj' }).map(z => ({ grupa: 'Zadania', tytul: `${z.numer} · ${z.tytul}`,
        opis: [z.maszyna, z.dlaKogo, z.zlecil].filter(Boolean).join(' · '), znacznik: z.etykieta, szukaj: z.opis,
        otworz: () => { KJ.idz('zlecenia'); global.HalaNaglowek.zaznacz(z.id); } })),
      ...W.listaAlertow({ alerty: hala.obiekty('alert'), slowniki: hala.slowniki, pracownicy: hala.pracownicy, teraz: hala.teraz() })
        .map(a => ({ grupa: 'Alerty', tytul: `${a.numer} · ${a.tytul}`, znacznik: a.etykieta, otworz: () => KJ.idz('alerty') })),
      ...W.listaReklamacji({ reklamacje: hala.obiekty('reklamacja'), slowniki: hala.slowniki, pracownicy: hala.pracownicy })
        .map(r => ({ grupa: 'Reklamacje', tytul: `${r.numer} · ${r.wyrobNazwa || r.wyrob}`, opis: [r.klient, r.liniaNazwa].filter(Boolean).join(' · '),
          znacznik: r.etykieta, otworz: () => KJ.idz('reklamacje') })),
    ], podpowiedz: 'Wpisz numer, tytuł, wyrób, klienta albo osobę.', znak: 'numer, tytuł, wyrób, klient',
    // 2026-12-10: dzwonek „Powiadomienia” — lista i ustawienia (dawniej w oknie konta).
    powiadomienia: { opis: 'Zadania od kierownika i alerty jakości — także przy zamkniętej aplikacji.', lokalne: false,
                     komunikat: (t, r) => KJ.komunikat(t, r), idz: w => KJ.idz(String(w.adres || 'zlecenia').replace(/^#/, '')) } });
    setTimeout(rysujPasek, LASKA_MS + 500);
    // Zegar zmiany i kolory planu zmieniają się z upływem czasu, nie tylko po zdarzeniu.
    setInterval(() => { rysujNaglowek(); if (KJ.biezacy && !KJ.biezacy.def.formularz) KJ.odswiez(); }, 60000);
    // Nowa wersja: odświeża sama, ale nie przy otwartym oknie ani formularzu (aktualizacja.js).
    global.HalaAktualizacja.pilnuj({ komunikat: KJ.komunikat, zajety: () => !!(KJ.biezacy && KJ.biezacy.def.formularz) });
  });
})(window);
