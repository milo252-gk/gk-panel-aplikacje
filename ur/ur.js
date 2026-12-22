/* Aplikacja Utrzymania Ruchu — rdzeń: logowanie, pasek połączenia, nawigacja,
   wspólne klocki ekranów (okna, komunikaty, zdjęcia, skaner) i powiadomienia.

   Całą łączność, pracę bez sieci i pamięć w telefonie daje hala.js. Tu jest
   tylko: zaloguj → słuchaj zmian → narysuj ekran z adresu (#awarie, #awaria/<id>…).
   Co pokazać, liczy widok.js (URWidok). Ekrany rejestrują się w UR.ekrany z osobnych
   plików (awarie.js, przeglady.js, kpi.js, plan.js), a start rusza po ich wczytaniu.
   Wzór: kj/web/kj.js — ten sam układ, żeby kto zna KJ, znał UR.                  */

(function (global) {
  'use strict';

  /* Komunikat, zdjęcia (aparat, miniatury, podgląd), „Nie wysłane”, pasek połączenia, skaner i nagłówek są we wspólnym
     ../wspolne/rdzen.js (HalaRdzen, etap 2 nocy 30.11/1.12 — ten sam kod co w KJ). Service worker kładzie pliki do pamięci
     przez Promise.allSettled, więc telefon może go nie mieć (pobranie nie udało się przy aktualizacji). Wtedy zamiast pustego
     ekranu mówimy, co zrobić. */
  if (!global.HalaRdzen) {
    console.error('GK Utrzymanie Ruchu: brak ../wspolne/rdzen.js (HalaRdzen) — aplikacja nie wystartuje bez niego.');
    const pokaz = () => {
      document.body.innerHTML = `<p class="blad" style="padding:20px">Aplikacja nie wczytała się do końca — w telefonie brakuje części nowej wersji.
        Odśwież aplikację, gdy będzie internet.</p><p style="padding:0 20px"><button type="button" class="glowny" id="odswiez-aplikacje">Odśwież</button></p>`;
      document.getElementById('odswiez-aplikacje').addEventListener('click', () => location.reload());
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pokaz); else pokaz();
    return;
  }
  const Rdzen = global.HalaRdzen;

  const W = global.URWidok;
  const $ = id => document.getElementById(id);
  const esc = Rdzen.esc;

  // 30 dni: KPI z telefonu (instrukcja §5) i „zrealizowane ostatnio” w przeglądach.
  const hala = global.Hala.utworz({ aplikacja: 'ur', typy: ['awaria', 'przeglad', 'licznik_maszyny', 'zlecenie', 'zgloszenie'], dni: 30 });

  const UR = global.UR = { hala, W, $, esc, ekrany: {}, biezacy: null,
    ik: Rdzen.ik };   // ikona liniowa z gk-ikony.js w <span class="ik">

  // ------------------------------------------------------------ kto i co może

  UR.ja = () => (hala.pracownik ? hala.pracownik.id : null);
  UR.mozna = (typ, slownik) => W.mozna(hala.kontrakt, hala.pracownik, typ, slownik);
  // Plan przeglądów: lider Utrzymania Ruchu (UI etap 2) — jedna reguła w widok.js (W.kierownikUR, testowana).
  UR.kierownikUR = () => W.kierownikUR(hala.pracownik);
  // R3 (2026-11-09): KPI i CSV tylko kierownik zakładu i administrator (W.mozeKpi) — nie lider Utrzymania Ruchu ani mechanik.
  UR.mozeKpi = () => W.mozeKpi(hala.pracownik);
  /* KPI z zakładkami (właściciel 19.12): „Moje i zespół” (#wyniki, HalaWyniki) · „Dział” (#kpi — dawne Statystyki UR, kpi.js). */
  UR.zakladkiKpi = biezaca => `<nav class="kpi-zakladki" aria-label="Część KPI">${[['wyniki', 'Moje i zespół'], ['kpi', 'Dział']]
    .map(([k, t]) => `<a href="#${k}"${k === biezaca ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  UR.stale = () => (hala.kontrakt && hala.kontrakt.stale) || {};
  UR.kontekst = () => ({ slowniki: hala.slowniki, pracownicy: hala.pracownicy, stale: UR.stale(), teraz: hala.teraz(),
                         ja: UR.ja(), kontrakt: hala.kontrakt, pracownik: hala.pracownik });

  /* Adresy rozszerzenia UR (/api/v1/ur/…: KPI za długie okresy, generator planu) — publiczne hala.zapytaj (prośba
     2026-09-25-ur-zapytanie-rozszerzenia.md spełniona; zapasowe przejście przez wewnętrzne api klienta usunięte
     w audycie 2026-10-12). Bez sieci rzuca błąd jak każde zapytanie.                                              */
  UR.zapytaj = (metoda, sciezka, cialo) => hala.zapytaj(metoda, sciezka, cialo);

  // ------------------------------------------------------------ komunikaty i okna

  /* rodzaj: ok (zielony) | alarm (czerwony) | uwaga (żółty) | bez rodzaju — ciemny, informacja; alarm i blad wiszą 7 s (D64).
     Kod we wspólnym rdzen.js (HalaRdzen.komunikat), wygląd w hala.css. */
  UR.komunikat = Rdzen.komunikat();

  /* Okno z pytaniem. przyciski: [{tekst, wartosc, glowny?, alarm?, sprawdz?(FormData)}]. Zwraca
     {wartosc, dane: FormData} klikniętego przycisku, a przy „Wstecz”/Esc — null. przy(okno) —
     opcjonalnie: podpięcie zachowań w treści (chipy, zdjęcia) zaraz po otwarciu.            */
  UR.okno = ({ tytul, tresc, przyciski, przy }) => new Promise(ok => {
    const o = $('okno');
    const lista = przyciski || [{ tekst: 'OK', wartosc: true, glowny: true }];
    // Przycisk z wartością false (Anuluj) nie wysyła formularza — inaczej Enter w polu
    // tekstowym „kliknąłby” pierwszy przycisk, czyli właśnie Anuluj.
    o.innerHTML = `<form class="okno-tresc">
      <h2>${esc(tytul)}</h2><div class="okno-cialo">${tresc || ''}</div>
      <p class="blad" role="alert" hidden></p>
      <div class="okno-przyciski">${lista.map((p, i) =>
        `<button type="${p.wartosc === false ? 'button' : 'submit'}" value="${i}" class="${p.glowny ? 'glowny' : ''} ${p.zielony ? 'zielony' : ''} ${p.alarm ? 'alarm' : ''}">${esc(p.tekst)}</button>`).join('')}</div></form>`;
    const f = o.querySelector('form');
    const zamknij = wynik => { o.close(); o.innerHTML = ''; ok(wynik); };
    for (const b of f.querySelectorAll('button[type="button"][value]')) b.addEventListener('click', () => zamknij({ wartosc: false, dane: new FormData(f) }));
    f.addEventListener('submit', ev => {
      ev.preventDefault();
      const i = ev.submitter && ev.submitter.value !== undefined ? +ev.submitter.value : lista.findIndex(p => p.wartosc !== false);
      const p = lista[i];
      if (p && p.sprawdz) {
        const blad = p.sprawdz(new FormData(f), f);
        if (blad) { const b = f.querySelector('.blad'); b.textContent = blad; b.hidden = false; b.classList.remove('wygaszony'); b.scrollIntoView({ block: 'nearest' }); return; }
      }
      zamknij(p ? { wartosc: p.wartosc, dane: new FormData(f), form: f } : null);
    });
    // Komunikat walidacji znika, gdy człowiek zaczyna poprawiać (inaczej wisiał do następnego kliknięcia). Gaśnie, ale zostawia
    // swoje miejsce (klasa .wygaszony = visibility: hidden): po wybraniu osoby w „Przekaż koledze” okno się kurczyło i przycisk
    // „Przekaż” przeskakiwał spod palca na komputerze (test UR 20.12 w nocy).
    for (const zd of ['input', 'change']) f.addEventListener(zd, () => { const b = f.querySelector('.blad'); if (b && !b.hidden) b.classList.add('wygaszony'); });
    // Enter w polu tekstowym nie wysyła okna (czytnik kodów kończy Enterem) — tylko przycisk.
    f.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.preventDefault(); });
    o.oncancel = ev => { ev.preventDefault(); zamknij(null); };      // Esc / „wstecz” — jedna obsługa na okno
    o.showModal();
    if (przy) przy(f);
    UR.wypelnijZdjecia(o);
    // showModal sam stawia fokus na pierwszym polu, a to na telefonie otwiera klawiaturę i zasłania
    // połowę okna. Pole dostaje fokus tylko, gdy pisanie jest głównym zadaniem okna (bez data-bez-fokusu).
    const pierwsze = o.querySelector('textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio])');
    if (pierwsze && pierwsze.dataset.bezFokusu === undefined) pierwsze.focus();
    else { const b = o.querySelector('.okno-przyciski button'); if (b) b.focus(); }
  });

  UR.potwierdz = async (tytul, tresc, tak, alarm) => {
    const w = await UR.okno({ tytul, tresc: tresc ? `<p>${esc(tresc)}</p>` : '', przyciski: [
      { tekst: 'Anuluj', wartosc: false }, { tekst: tak || 'Tak', wartosc: true, glowny: !alarm, alarm: !!alarm }] });
    return !!(w && w.wartosc);
  };

  /* Chipy w oknie: <div class="chipy" data-pole="nazwa" data-wiele?> z <button data-wartosc>.
     Wybór trafia do ukrytego pola (wiele — oddzielone „\n”), więc FormData ma go jak zwykłe pole. */
  UR.chipy = (nazwa, opcje, wybrane, wiele) => {
    const zazn = new Set([].concat(wybrane || []));
    return `<div class="chipy" data-pole="${esc(nazwa)}" ${wiele ? 'data-wiele' : ''}>${opcje.map(o =>
      `<button type="button" data-wartosc="${esc(o.kod)}" aria-pressed="${zazn.has(o.kod)}">${esc(o.nazwa)}</button>`).join('')}</div>
      <input type="hidden" name="${esc(nazwa)}" value="${esc(Array.from(zazn).join('\n'))}">`;
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('.chipy button[data-wartosc]');
    if (!b) return;
    const grupa = b.parentElement, wiele = grupa.hasAttribute('data-wiele');
    const wlaczony = b.getAttribute('aria-pressed') !== 'true';
    if (!wiele) for (const x of grupa.querySelectorAll('button')) x.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-pressed', String(wlaczony));
    const pole = grupa.parentElement.querySelector(`input[type=hidden][name="${grupa.dataset.pole}"]`);
    if (pole) {
      pole.value = Array.from(grupa.querySelectorAll('button[aria-pressed="true"]')).map(x => x.dataset.wartosc).join('\n');
      pole.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  UR.lista = (dane, nazwa) => String(dane.get(nazwa) || '').split('\n').filter(Boolean);

  // ------------------------------------------------------------ zdjęcia

  /* Zdjęcie jednym dotknięciem (aparat → zmniejszenie → kolejka plików w telefonie; zwraca id pliku albo null), miniatury
     i podgląd na cały ekran: wspólny rdzen.js (HalaRdzen.zdjecia). Słuchacze pola plik-zdjecia rejestrują się tutaj, w tym
     samym miejscu co wcześniej. Podgląd UR woła w swoim słuchaczu pola zdjęć niżej (tylko przy zamkniętym oknie). */
  const zdjeciaRdzen = Rdzen.zdjecia({ hala, komunikat: (t, r) => UR.komunikat(t, r), okno: o => UR.okno(o), ik: (n, r) => UR.ik(n, r) });
  UR.zrobZdjecie = zdjeciaRdzen.zrobZdjecie;
  UR.miniatury = zdjeciaRdzen.miniatury;
  UR.wypelnijZdjecia = zdjeciaRdzen.wypelnijZdjecia;

  /* Pole zdjęć w formularzu: <div class="zdjecia" data-zdjecia="klucz"> z miniaturami i „Dodaj zdjęcie” (K-H1, 2026-12-07: wspólny
     przycisk .hala-dodaj-zdjecie z hala.css — aparat obok napisu, jak w GK Produkcja, KJ i oknach wspólnych).
     Ids trzyma ukryte pole (JSON), więc przechodzą przez FormData i brudnopis jak tekst.  */
  UR.poleZdjec = (nazwa, ids) => `<div class="zdjecia" data-zdjecia="${esc(nazwa)}">${UR.miniatury(ids, true)}
      <button type="button" class="hala-dodaj-zdjecie" data-dodaj-zdjecie><span class="hala-ikona" aria-hidden="true">${window.GKIkony ? GKIkony.html('aparat', 20) : ''}</span>Dodaj zdjęcie</button>
      <input type="hidden" name="${esc(nazwa)}" value="${esc(JSON.stringify(ids || []))}"></div>`;
  UR.zdjeciaZ = (dane, nazwa) => { try { return JSON.parse(dane.get(nazwa) || '[]'); } catch (e) { return []; } };
  document.addEventListener('click', async ev => {
    const dodaj = ev.target.closest && ev.target.closest('[data-dodaj-zdjecie]');
    const usun = ev.target.closest && ev.target.closest('[data-usun-zdjecie]');
    const pole = (dodaj || usun) && (dodaj || usun).closest('[data-zdjecia]');
    if (!pole) {
      const img = ev.target.closest && ev.target.closest('figure.miniatura img');
      // 14.12.2026: powiększenie NAD oknem (rdzen.js → powiekszenie) — działa też w otwartym oknie, które zostaje pod spodem.
      if (img && img.src) zdjeciaRdzen.pokazPodglad(img);
      return;
    }
    const ukryte = pole.querySelector('input[type=hidden]');
    let ids = []; try { ids = JSON.parse(ukryte.value || '[]'); } catch (e) { ids = []; }
    if (usun) { ids = ids.filter(x => x !== usun.dataset.usunZdjecie); hala.usunPlik(usun.dataset.usunZdjecie).catch(() => {}); }   // etap 3: usunięcie zdjęcia naprawdę usuwa plik z telefonu
    if (dodaj) {
      if (ids.length >= W.MAKS_ZDJEC) { UR.komunikat(`Najwyżej ${W.MAKS_ZDJEC} zdjęć.`, 'uwaga'); return; }
      const id = await UR.zrobZdjecie();
      if (!id) return;
      ids.push(id);
    }
    ukryte.value = JSON.stringify(ids);
    pole.querySelectorAll('figure.miniatura').forEach(f => f.remove());
    pole.insertAdjacentHTML('afterbegin', UR.miniatury(ids, true));
    UR.wypelnijZdjecia(pole);
    ukryte.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // ------------------------------------------------------------ skaner

  // HalaSkaner sprawdzany przy każdym skanie (rdzen.js, HalaRdzen.skanuj): bez niego „Brak skanera. Odśwież aplikację.”
  UR.skanuj = Rdzen.skanuj({ komunikat: (t, r) => UR.komunikat(t, r) });

  /* Skan maszyny jako dowód obecności (awaria „Na miejscu”, start przeglądu). Zła maszyna
     jest odrzucana w telefonie, zanim cokolwiek pójdzie do huba. Wpisany sam kod („WT-01”) działa
     jak skan naklejki (W.sprawdzMaszyne → qr „HALA:M:WT-01”). Zły kod: okno skanera wraca od razu z błędem
     w tytule — bez okna „Zła maszyna” i drugiego dotknięcia „Skanuj jeszcze raz”. Zwraca qr albo null (Anuluj). */
  UR.skanujMaszyne = async (maszyna, tytul) => {
    let blad = null;
    for (;;) {
      const t = await UR.skanuj(blad || tytul || 'Zeskanuj maszynę', `Kod ${maszyna}`);
      if (t === null) return null;
      const s = W.sprawdzMaszyne(t, hala.slowniki, maszyna);
      if (s.ok) return s.qr;
      UR.brzeczyk.blad();
      blad = s.blad;
    }
  };

  // ------------------------------------------------------------ powiadomienia (przy otwartej aplikacji)

  /* Mechanik ma telefon w kieszeni i hałas wokół: dźwięk + wibracja + powiadomienie systemowe.
     Przy ZAMKNIĘTEJ aplikacji — Web Push (D28, Moje konto → Powiadomienia).
     Dźwięki ze wspólnego zestawu GK (gk-dzwieki.js): przeglądarka gra dopiero po pierwszym dotknięciu strony,
     dlatego dzwonek w nagłówku pokazuje, czy dźwięk już działa (R-5, 2026-12-07; dawniej baner).  */
  // Jeden zestaw dźwięków GK (gk-dzwieki.js, 2026-10-16) — dawny brzęczyk z falą prostokątną brzmiał jak gra 8-bitowa.
  const GD = () => global.GKDzwieki;
  UR.brzeczyk = {
    // Awaria: dzwonek alarmowy; zatrzymanie (pilna) — gęściej, trzy serie (D55, wspólny dzialania.js).
    awaria(pilna) { if (global.HalaDzwieki) global.HalaDzwieki.zagraj('awaria', pilna); else if (GD()) GD().zagraj(pilna ? 'zatrzymanie' : 'awaria'); },
    // „Przekazano Ci awarię” to informacja dla mnie, nie nowy alarm na hali — „ding-dong” jak pilne zadanie.
    pilne() { if (GD()) GD().zagraj('pilne'); },
    blad() { if (GD()) GD().zagraj('blad'); },
    ok() { if (GD()) GD().zagraj('sukces'); },
  };
  UR.powiadomienia = {
    dostepne: () => 'Notification' in global,
    stan: () => ('Notification' in global ? Notification.permission : 'brak'),
    async wlacz() {
      if (!('Notification' in global)) return 'brak';
      try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
    },
    async pokaz(p) {
      if (!('Notification' in global) || Notification.permission !== 'granted') return;
      const opcje = { body: p.tresc, tag: 'awaria-' + (p.obiekt || ''), renotify: true, requireInteraction: !!p.pilna,
                      icon: 'ikona-192.png', badge: 'ikona.svg', data: { adres: W.adresPowiadomienia(p) } };
      // Przez service worker, bo „new Notification” nie działa na Androidzie; bez workera (http) — wprost.
      try {
        const rej = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
        if (rej) { await rej.showNotification(p.tytul, opcje); return; }
      } catch (e) { /* niżej */ }
      try { const n = new Notification(p.tytul, opcje); n.onclick = () => { global.focus(); location.hash = W.adresPowiadomienia(p); n.close(); }; } catch (e) { /* – */ }
    },
  };
  // Dotknięcie powiadomienia (przez service worker) → karta awarii.
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', ev => {
      if (ev.data && ev.data.typ === 'otworz' && ev.data.adres) { global.focus(); location.hash = ev.data.adres; }
    });
  }

  /* Nowe zdarzenie z huba (strumień albo dociągnięcie po powrocie sieci). Po otwarciu aplikacji
     hala.js dociąga zaległe zdarzenia — o starych awariach nie dzwonimy (lista i tak je pokazuje),
     a kilka naraz składamy w jedno powiadomienie.                                             */
  let paczkaPowiadomien = [], paczkaZegar = null;
  hala.na('zdarzenie', z => {
    if (!hala.zalogowany()) return;
    // Awaria z telefonu: „naprawa nie pomogła” dzwoni tylko u mechanika, który ją prowadzi (audyt 2026-10-12).
    const p = W.powiadomienie(z, Object.assign(UR.kontekst(), { awaria: z && z.obiekt ? hala.obiekt('awaria', z.obiekt) : null }));
    if (!p || !W.swieze(z, hala.teraz())) return;
    paczkaPowiadomien.push(p);
    clearTimeout(paczkaZegar);
    paczkaZegar = setTimeout(() => {
      const lista = paczkaPowiadomien; paczkaPowiadomien = [];
      const pilna = lista.some(x => x.pilna);
      // Rodzaj dźwięku z powiadomienia (widok.js): nowa awaria / zatrzymanie — alarm, przekazanie — „ding-dong”.
      const alarm = lista.filter(x => x.dzwiek !== 'pilne');
      if (alarm.length) UR.brzeczyk.awaria(alarm.some(x => x.pilna && !x.dzwiek)); else UR.brzeczyk.pilne();
      // 2026-12-10: każde powiadomienie także na liście okna dzwonka (3 dni) — mechanik zobaczy, co przyszło, gdy telefon był w kieszeni.
      for (const x of lista) global.HalaKonto.dodajPowiadomienie(hala, { klucz: `ur|${x.obiekt || ''}|${x.tytul}`, rodzaj: 'awaria', tytul: x.tytul,
        tresc: x.tresc, adres: W.adresPowiadomienia(x), pilne: !!x.pilna });
      if (lista.length === 1) { UR.powiadomienia.pokaz(lista[0]); UR.komunikat(lista[0].tytul, pilna ? 'alarm' : 'uwaga'); }
      else {
        UR.powiadomienia.pokaz({ tytul: W.tytulPaczki(lista), tresc: lista.map(x => x.tytul).join(' · '), pilna, obiekt: '' });
        UR.komunikat(W.tytulPaczki(lista), pilna ? 'alarm' : 'uwaga');
      }
      migajTytulem(lista.length);
    }, 400);
  });

  // Tytuł karty mruga, dopóki mechanik nie wróci do aplikacji (karta w tle przeglądarki).
  const TYTUL = document.title;
  let mruganie = null;
  function migajTytulem(n) {
    if (document.visibilityState === 'visible') return;
    clearInterval(mruganie);
    let i = 0;
    mruganie = setInterval(() => { document.title = i++ % 2 ? TYTUL : `(${n}) Awaria!`; }, 1000);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { clearInterval(mruganie); document.title = TYTUL; }
  });

  // ------------------------------------------------------------ nawigacja

  UR.ekran = (nazwa, def) => { UR.ekrany[nazwa] = def; };
  // Zlecenia od kierownika (Panel → dział „ur”): wspólny ekran z wspolne/zlecenia.js.
  /* Przyjęcie checklisty działu „ur” (zgłoszenie właściciela 2026-11-26: jak w Magazynie, także jako kierownik) — przycisk „Przyjmuję zlecenia” na
     karcie checklisty w Zleceniach (to samo zdarzenie zlecenie.przyjete co „Przyjmuję” zwykłego zlecenia); tylko nieprzyjęta checklista tego działu bez cudzego wykonawcy. */
  const przyjmijChecklisty = z => {
    const o = hala.obiekt('zlecenie', z.id), d = (o && o.dane) || {}, role = (hala.pracownik && hala.pracownik.role) || [];
    return !!o && d.dzial === 'ur' && !d.przyjal && role.some(r => ['mechanik', 'kierownik_ur'].includes(r))
      && !(d.wykonawca && d.wykonawca !== (hala.pracownik || {}).id);
  };
  UR.ekran('zlecenia', { rysuj: el => global.HalaZlecenia.rysuj(el, hala, { dzial: 'ur', komunikat: t => UR.komunikat(t, 'ok'), przyjmijChecklisty }) });
  // D5 (właściciel 2026-11-17): Pulpit = ekran startowy (pusty adres) — kafelki liczb jak w Panelu, tylko niezerowe, klik → lista.
  // Dotychczasowe ekrany i adresy (#awarie, #przeglady, #awaria/<id> z powiadomień) działają bez zmian.
  const IKONY_CZEKA = { awaria: 'awaria', przeglad: 'przeglady', zlecenie: 'zlecenia' };      // te same ikony co zakładki dolnego paska
  /* Właściciel 21.12: na końcu Pulpitu blok „Zadania na tę zmianę” ze zwykłymi zadaniami działu (HalaZlecenia, naPulpicie) — jak na Pulpicie
     Zakładu. Jeden stały element: Pulpit przerysowuje się przy każdej zmianie, a otwarty w bloku formularz „Zrobione” musi przetrwać. */
  const blokNaZmiane = document.createElement('div');
  blokNaZmiane.className = 'pulpit-na-zmiane';
  UR.ekran('pulpit', {
    rysuj(el) {
      const k = UR.kontekst();
      const p = W.pulpit({ przeglady: hala.obiekty('przeglad'), awarie: hala.obiekty('awaria'), zlecenia: global.HalaZlecenia.doZrobienia(hala, { dzial: 'ur' }),
                           slowniki: hala.slowniki, pracownicy: hala.pracownicy, stale: k.stale, teraz: k.teraz, ja: k.ja });
      // Kafelki GK (blok GK-KAFELKI w hala.css, właściciel 2026-12-07): siatka i wygląd z bloku (telefon dwa w rzędzie, nieparzysty ostatni
      // na całą szerokość — zastąpiło układ 3/4/5 z K-H15), „i” z definicją w prawym górnym rogu; link do listy = <a class="gk-kafelek-cel">
      // obok „i” (przycisk nie może leżeć w linku). Pod kafelkami lista „Czeka na Ciebie” (K-H15, W.czekaNaCiebie) — pusta = schowana.
      // 21.12: zwykłe zadania są tylko w bloku „Zadania na tę zmianę” (niżej), nie w „Czeka na Ciebie”.
      const cz = p.spokoj ? { wiersze: [], reszta: [], ile: 0 } : W.czekaNaCiebie({ przeglady: hala.obiekty('przeglad'), awarie: hala.obiekty('awaria'),
        slowniki: hala.slowniki, pracownicy: hala.pracownicy,
        stale: k.stale, teraz: k.teraz, ja: k.ja });
      const czeka = !cz.ile ? '' : `<section class="czeka-na-ciebie${cz.pilne ? '' : ' bez-pilnych'}" aria-labelledby="t-czeka">
          <h2 id="t-czeka">${UR.ik('ostrzezenie', 18)}Czeka na Ciebie <span class="znacznik ${cz.pilne ? 'alarm' : 'neutral'}">${cz.ile}</span></h2>
          <div class="lista">${cz.wiersze.map(w => `<a class="karta czeka-wiersz" href="${esc(w.adres)}" data-czeka="${esc(w.rodzaj)}">
              <span class="czeka-ikona" aria-hidden="true">${UR.ik(IKONY_CZEKA[w.rodzaj], 20)}</span>
              <span class="czeka-tresc"><b>${esc(w.tytul)}</b>
                <span class="czeka-opis">${w.znacznik ? `<span class="znacznik ${esc(w.klasa)}">${esc(w.znacznik)}</span>` : ''}${w.opis ? `<span class="slaby">${esc(w.opis)}</span>` : ''}</span></span>
              <span class="czeka-dalej" aria-hidden="true">${UR.ik('szewron-prawo', 16)}</span></a>`).join('')}
            ${cz.reszta.map(r => `<a class="czeka-reszta" href="${esc(r.adres)}">Jeszcze ${r.ile} — ${esc(r.nazwa)}${UR.ik('szewron-prawo', 16)}</a>`).join('')}</div>
        </section>`;
      // Decyzja właściciela 10.12: kafelek „Moje zadania w terminie” (wyniki.js → kafelekMoich) — zawsze, także gdy nic nie czeka; dotknięcie
      // otwiera Moje wyniki. Po pobraniu z serwera przerysowuje Pulpit, tylko gdy nadal jest na ekranie.
      const moje = global.HalaWyniki ? global.HalaWyniki.kafelekMoich(hala, { adres: '#wyniki', powtorz: () => { if (UR.biezacy && UR.biezacy.nazwa === 'pulpit') pokazEkran(); } }) : '';
      // Właściciel 19.12: Pulpit bez widocznego nagłówka, jak u Lidera, Magazynu i Zarządu (Pulpit podświetlony na pasku); tytuł dla czytnika ekranu zostaje.
      el.innerHTML = `<h1 class="dla-czytnika">Pulpit</h1>` + (p.spokoj ? `<p class="spokoj pusto ok">${UR.ik('haczyk', 18)}Wszystko w porządku — nic nie czeka</p>${moje ? `<div class="gk-kafelki hala-kafelki pulpit-kafelki">${moje}</div>` : ''}`
        : `<div class="gk-kafelki hala-kafelki pulpit-kafelki">${p.kafelki.map(x => `<div class="gk-kafelek${x.klasa ? ' ' + esc(x.klasa) : ''}" data-kafel="${esc(x.kod)}" title="${esc(global.HalaMiary.title(x.info))}"><a class="gk-kafelek-cel" href="${esc(x.adres)}"><span class="etykieta">${esc(x.etykieta)}</span><b>${x.liczba}</b></a>${global.HalaMiary.przycisk(x.info)}</div>`).join('')}${moje}</div>${czeka}`);
      el.append(blokNaZmiane);
      global.HalaZlecenia.rysuj(blokNaZmiane, hala, { dzial: 'ur', komunikat: t => UR.komunikat(t, 'ok'), przyjmijChecklisty, naPulpicie: true });
      global.HalaMiary.podlacz(el);
    },
  });
  // D56: „Skanuj” na wierzchu każdego ekranu — skan maszyny → zadanie, awaria albo nieprawidłowość.
  if (global.HalaDzialania) global.HalaDzialania.przyciskSkanu(hala, { zlecenia: () => ({ dzial: 'ur' }), otworzZlecenia: () => UR.idz('zlecenia'),
                                                                        komunikat: t => UR.komunikat(t, 'ok') });
  // Awarie UR gra samo (brzęczyk z paczką powiadomień) — wspólny moduł tylko gong pilnych zleceń (D55).
  global.HalaZlecenia.sledz(hala, () => ({ dzial: 'ur' }), (z, o) => UR.komunikat(global.HalaZlecenia.opisPowiadomienia(z, o)), { awarie: false });
  UR.idz = adres => { if (location.hash !== '#' + adres) location.hash = adres; else pokazEkran(); };

  // #awaria/<id> bez tej awarii w telefonie (np. dotknięty push przed synchronizacją) → lista (URWidok.ekranZAdresu).
  // Ekrany spoza roli (np. Prezes #plan) → jak nieznany adres (W.ekranyRoli; audyt po aktualizacji 2, 18.12).
  const adres = () => W.ekranZAdresu(location.hash, W.ekranyRoli(Object.keys(UR.ekrany), hala.pracownik), id => !!hala.obiekt('awaria', id));

  function pokazEkran() {
    if (!hala.zalogowany()) return;
    const a = adres();
    const def = UR.ekrany[a.nazwa];
    UR.biezacy = Object.assign({ def }, a);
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
    UR.wypelnijZdjecia(el);
  }
  function pokazBlad(e) {
    console.error(e);
    $('ekran').innerHTML = `<p class="pusto blad">Coś poszło nie tak: ${esc(e && e.message)}. Wróć do listy awarii i spróbuj jeszcze raz.</p>`;
  }
  global.addEventListener('hashchange', () => { pokazEkran(); global.scrollTo(0, 0); });

  /* Strumień przyniósł zmianę: ekran rysujemy od nowa (raz na klatkę), ale nie spod palca —
     otwarte okno, pole w trakcie pisania i rozwinięte sekcje zostają.                  */
  let zaplanowane = false, czekaNaFokus = false, wymus = false;
  /* Palec na ekranie: przerysowanie między dotknięciem a puszczeniem podmienia przycisk i „click”
     nie przychodzi — mechanik w rękawicy musi dotknąć drugi raz (błąd z przeglądu kodu). Czekamy,
     aż palec zejdzie z ekranu, i dopiero wtedy rysujemy. */
  // Etap 3: osłona jest wspólna dla Panelu, Lidera, UR i KJ (wspolne/palec.js) — z zabezpieczeniem na zgubione puszczenie.
  const palec = global.HalaPalec.zainstaluj(() => UR.odswiez());
  UR.odswiez = powod => {
    if (powod === 'wymus') wymus = true;
    if (palec.zajety()) return;
    if (zaplanowane) return;
    zaplanowane = true;
    requestAnimationFrame(() => {
      zaplanowane = false;
      const w = wymus; wymus = false;
      if (!hala.zalogowany() || !UR.biezacy) return;
      // Lista stała zamiast karty z powiadomienia, bo awarii jeszcze nie było — doszła, więc pokazujemy jej kartę.
      if (UR.biezacy.zastepczy && UR.biezacy.czeka && hala.obiekt('awaria', UR.biezacy.czeka)) { pokazEkran(); return; }
      rysujNaglowek();
      rysujPlakietki();
      const def = UR.biezacy.def, el = $('ekran');
      if (def.odswiez) { def.odswiez(el, UR.biezacy.parametr); return; }      // ekran sam wie, co podmienić
      const a = document.activeElement;
      if (!w && a && el.contains(a) && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName)) {
        if (!czekaNaFokus) { czekaNaFokus = true; el.addEventListener('focusout', () => { czekaNaFokus = false; UR.odswiez(); }, { once: true }); }
        return;
      }
      const rozwiniete = new Set(Array.from(el.querySelectorAll('details[open] > summary')).map(x => x.textContent.replace(/\d+/g, '#')));
      const y = global.scrollY;
      try { def.rysuj(el, UR.biezacy.parametr); } catch (e) { pokazBlad(e); }
      for (const x of el.querySelectorAll('details > summary')) if (rozwiniete.has(x.textContent.replace(/\d+/g, '#'))) x.parentElement.open = true;
      UR.wypelnijZdjecia(el);
      global.scrollTo(0, y);
    });
  };

  // Zmiana w nagłówku („Poza zmianą” jak w Liderze), osoba i rola w menu na komputerze — rdzen.js (HalaRdzen.naglowek).
  const rysujNaglowek = Rdzen.naglowek({ hala, godzina: g => W.godzina(g), aplikacja: 'ur' });

  /* Plakietki na zakładkach: ile awarii czeka na przyjęcie i ile przeglądów jest opóźnionych. */
  function rysujPlakietki() {
    const nowe = hala.obiekty('awaria', a => a.aktywny && a.status === 'zgloszona').length;
    const teraz = hala.teraz();
    const opoz = hala.obiekty('przeglad', p => p.aktywny && W.statusPrzegladu(p, teraz).kod === 'opozniony').length;
    const ustaw = (id, n) => { const e = $(id); e.hidden = !n; e.textContent = n > 99 ? '99+' : String(n); };
    ustaw('licznik-nowych', nowe);
    ustaw('licznik-opoznionych', opoz);
    ustaw('licznik-zlecen', global.HalaZlecenia.doZrobienia(hala, { dzial: 'ur' }));
  }

  // ------------------------------------------------------------ logowanie

  function komunikatBledu(e) {
    // fetch bez sieci rzuca TypeError z angielskim tekstem przeglądarki — zamieniamy na instrukcję.
    if (!e || e instanceof TypeError || !e.kod) return 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.';
    if (e.ustawione || (e.kod === 403 && e.powod)) return e.message;   // D43: hasło ustawione / stara wersja — tekst huba
    if (e.kod === 403) return 'To konto nie ma dostępu do modułu Utrzymanie Ruchu (GK Produkcja). Zaloguj się kontem Pracownika albo Lidera Utrzymania Ruchu.';
    // 400/401/429 hub opisuje po polsku i mówi, co zrobić („Złe imię i nazwisko albo hasło”, pauza po złych próbach).
    return e.message || 'Nie udało się zalogować. Sprawdź identyfikator i hasło.';
  }
  UR.komunikatBledu = komunikatBledu;

  /* Logowanie identyfikatorem i hasłem (D24, D43; od 2026-11-26 bez PIN-u): identyfikator to kod z karty (aparat albo czytnik
     „piszący” jak klawiatura i kończący Enterem) albo login. Enter z czytnika przenosi do drugiego pola, zamiast
     wysyłać pusty sekret. Drugie pole: zawsze hasło — konto.js. */
  const poleSekretu = HalaKonto.poleLogowania({ hala, ident: $('identyfikator'), sekret: $('pin'), etykieta: $('pin-etykieta') });
  async function zaloguj() {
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
    try {
      await HalaKonto.zaloguj(hala, { identyfikator: ident, pin }, { komunikat: UR.komunikat });
      $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez();
      pokazSesje();
    } catch (e) {
      // Hub przyjął logowanie, a potknęło się wczytywanie stanu — sesja jest, resztę dociągnie synchronizacja.
      if (hala.zalogowany()) { $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez(); pokazSesje(); return; }
      blad.textContent = komunikatBledu(e);
      blad.hidden = false;
      $('pin').value = '';
      if (e && e.powod === 'wymagane_haslo') poleSekretu.haslo();     // wpisany dawny PIN — „Logowanie PIN-em wyłączone”
      $('pin').focus();
    } finally {
      for (const b of document.querySelectorAll('#formularz-logowania button')) b.disabled = false;
    }
  }

  $('formularz-logowania').addEventListener('submit', ev => { ev.preventDefault(); zaloguj(); });
  // 21.12 (właściciel): logowanie tylko imieniem i nazwiskiem i hasłem — bez przycisku skanu karty aparatem.

  async function wyloguj() {
    const k = hala.stanKolejki().moje;
    if (k && !(await UR.potwierdz('Wylogować?', `Czeka na wysłanie: ${k}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    await hala.wyloguj();
    /* Następna osoba na wspólnym telefonie zaczyna od ekranu startowego, nie od Ustawień, z których zwykle się wylogowuje
       (recenzja 11.12, B2): adres bez #… — pokazEkran czyta go po zalogowaniu. */
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);   // stopka menu na komputerze, jak w GK Trasy
  /* „Personalizacja” w nagłówku (właściciel 10.12; wspólne okno z ../wspolne/konto.js, wygląd zapisany na koncie). Konto (Zmień hasło,
     Wyloguj) — Więcej → Ustawienia → Moje konto; „Czeka na wysłanie” — żółty pasek pod nagłówkiem; powiadomienia — okno dzwonka. */
  global.HalaKonto.przyciskPersonalizacji($('konto'), hala, { aplikacja: 'ur', komunikat: (t, r) => UR.komunikat(t, r), wyloguj });
  global.HalaKonto.pilnujWygladu(hala);
  global.HalaKonto.pasekCzeka(hala, { komunikat: (t, r) => UR.komunikat(t, r) });    // 14.12: bez „Nie wysłane: N”
  global.HalaKonto.stopkaMenu(hala, { aplikacja: 'ur', instrukcja: 'instrukcja.html', wyloguj });

  function pokazSesje() {
    const z = hala.zalogowany();
    if (!z) { clearInterval(mruganie); document.title = TYTUL; }      // po „Wyjdź” tytuł nie woła już o awarie
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    document.body.classList.toggle('kierownik-ur', z && UR.kierownikUR());
    document.body.classList.toggle('kpi-ur', z && UR.mozeKpi());
    rysujPasek();
    if (z) { rysujNaglowek(); rysujPlakietki(); pokazEkran(); pilnujOknaBezQr(); } else if (global.matchMedia && global.matchMedia('(pointer: fine)').matches) { setTimeout(() => $('identyfikator').focus(), 0); }   // na telefonie fokus = klawiatura zasłania pół ekranu
  }

  /* 20.12 (decyzja właściciela): okno „Przeglądy i awarie bez QR” — RAZ na osobę, tylko Pracownik UR i Lider UR (W.oknoBezQr).
     Wzór: okno „Auto czeka na załadunek” magazynierów (wspolne/klient/zlecenia.js → pokazOknoZaladunku) — ten sam dialog
     .hala-okno.hala-zaladunek-okno, „Rozumiem” (a także X, Esc i gest wstecz — osoba okno widziała) pamiętane w localStorage dla osoby
     (klucz hala.ur.okno-bez-qr.<osoba>). Nie wyskakuje nad innym oknem, przy schowanej karcie ani w ukrytej ramce powłoki GK Produkcja
     (moduł UR wczytany w tle) — wtedy patrzy znowu za 3 s. */
  const przeczytaneBezQr = new Set();                // gdy localStorage nie działa — choć do końca strony
  let zegarBezQr = null;
  function pilnujOknaBezQr() {
    clearTimeout(zegarBezQr);
    if (!hala.zalogowany() || !hala.pracownik) return;
    const ja = hala.pracownik.id;
    let zapisane = null;
    try { zapisane = global.localStorage.getItem('hala.ur.okno-bez-qr.' + ja); } catch (e) { zapisane = null; }
    const t = W.oknoBezQr(hala.pracownik, !!zapisane || przeczytaneBezQr.has(ja));
    if (!t) return;
    let ramka = null;
    try { ramka = global.frameElement; } catch (e) { ramka = null; }
    if ((ramka && (ramka.classList.contains('ukryta') || ramka.hidden)) || document.hidden || document.querySelector('dialog[open]')) {
      zegarBezQr = setTimeout(pilnujOknaBezQr, 3000);
      return;
    }
    let d = $('ur-bez-qr-okno');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'ur-bez-qr-okno';
      d.className = 'hala-okno hala-zaladunek-okno';
      d.setAttribute('role', 'alertdialog');
      d.setAttribute('aria-labelledby', 'ur-bez-qr-tytul');
      document.body.appendChild(d);
    }
    d.innerHTML = `<form method="dialog">
      <h2 id="ur-bez-qr-tytul">${global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('aparat', 28)}</span>` : ''}<span>${esc(t.tytul)}</span></h2>
      ${t.zdania.map(z => `<p class="hala-zaladunek-zdanie">${esc(z)}</p>`).join('')}
      <div class="hala-okno-przyciski hala-zaladunek-przyciski"><button type="button" class="glowny" data-rozumiem>Rozumiem</button></div></form>`;
    const zamknij = () => {
      d.onclose = null;
      przeczytaneBezQr.add(ja);
      try { global.localStorage.setItem('hala.ur.okno-bez-qr.' + ja, '1'); } catch (e) { /* pełna albo wyłączona pamięć */ }
      if (d.open) d.close();
    };
    d.querySelector('[data-rozumiem]').addEventListener('click', zamknij);
    d.onclose = zamknij;
    d.showModal();
    const b = d.querySelector('[data-rozumiem]'); if (b && b.focus) b.focus();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pilnujOknaBezQr(); });

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  /* Pasek połączenia: rdzen.js (HalaRdzen.pasek) — wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia), tylko zapisy zalogowanej
     osoby, 5 s łaski po otwarciu (bez niej każde odświeżenie mignęłoby „Brak sieci”). Fabryka woła się tutaj, przy wczytaniu
     skryptu jak dawniej: od tej chwili liczy się okres łaski i tu rejestruje się kliknięcie (lista „Nie wysłane”). */
  const pasekPolaczenia = Rdzen.pasek({ hala, zadzwon: 'do lidera Utrzymania Ruchu', idz: a => UR.idz(a) });
  const rysujPasek = pasekPolaczenia.rysuj;
  const LASKA_MS = pasekPolaczenia.LASKA_MS;
  UR.online = () => !!hala.polaczenie.strumien || !!(hala.polaczenie.dociaganie && !hala.polaczenie.blad) || (hala.polaczenie.online && !hala.polaczenie.blad);

  /* „Nie wysłane” = zapisy odrzucone przez serwer: nic nie znika samo — człowiek czyta powód i decyduje (KONTRAKT §5.2).
     Ekran, „Spróbuj ponownie” (kolejka-ui.js) i „Usuń z listy” (pyta czerwonym „Usuń”: alarm) — rdzen.js (HalaRdzen.ekranOdrzucone). */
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
    if (!tresc) { el.innerHTML = `<a class="wstecz" href="#${wstecz[0]}">${UR.ik('szewron-lewo', 18)}${wstecz[1]}</a><div class="ekran-tresc"></div>`; tresc = el.lastElementChild; }
    return def.rysuj(tresc, parametr);
  } });
  UR.ekran('odrzucone', zPowrotem(Rdzen.ekranOdrzucone({ hala, kiedy: (c, t) => W.kiedy(c, t), alarm: true, kolejka: () => pasekPolaczenia.kolejka(),
                                               potwierdz: (t, tr, tak, alarm) => UR.potwierdz(t, tr, tak, alarm),
                                               pokazEkran: () => pokazEkran(), komunikat: (t, r) => UR.komunikat(t, r) })));


  // ------------------------------------------------------------ „Więcej”

  // Etap 6a: awarie i nieprawidłowości zgłoszone przez tę osobę, ze statusem (wspolne/dzialania.js); w menu podświetla „Więcej”.
  UR.ekran('zgloszenia', zPowrotem({ zakladka: 'wiecej', rysuj: el => global.HalaDzialania.mojeZgloszenia(el, hala) }));

  // D98: terminowość i liczba zleceń tej osoby (wspolne/wyniki.js — ten sam ekran w Liderze, KJ; w Panelu pełny raport).
  // Właściciel 19.12: KPI — moje i zespołu, pozycja paska (dawne „Moje wyniki” w Więcej).
  // Właściciel 19.12 (KPI zastępuje Statystyki): kto ma Statystyki UR (UR.mozeKpi), widzi je w KPI jako zakładkę „Dział” (#kpi, kpi.js).
  UR.ekran('wyniki', { rysuj: el => global.HalaWyniki.rysuj(el, hala, { tryb: 'moje', klucz: 'ur-wyniki', tytul: 'KPI',
    zakladki: UR.mozeKpi() ? UR.zakladkiKpi('wyniki') : '' }) });

  /* Urlopy zespołu (właściciel 2026-11-26): lider UR i Menedżer wpisują urlopy tutaj — ten sam ekran co Panel → Administracja → Urlopy
     (wspolne/klient/urlopy.js). Komu wolno wpisać, pilnuje hub (R5); bez uprawnień ekran tylko to mówi. */
  UR.ekran('urlopy', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.Hala.mozeUrlopyZespolu(hala.pracownik)) { el.innerHTML = '<h1>Urlopy zespołu</h1><p class="pusto">Urlopy zespołu wpisuje tu Lider Utrzymania Ruchu albo Menedżer. Kierownik zakładu wpisuje je w module Zakład: Administracja → Urlopy.</p>'; return; }
      // wspolne/urlopy.js (26.11) może nie dojść przy pierwszym starcie po wydaniu (stara kopia strony).
      if (!global.HalaUrlopy) { el.innerHTML = '<p class="slaby">Odśwież aplikację, żeby zobaczyć urlopy zespołu.</p>'; return; }
      global.HalaUrlopy.rysuj(el, hala, { tytul: 'Urlopy zespołu', komunikat: (t, r) => UR.komunikat(t, r === 'ok' ? 'ok' : 'alarm'),
                                         potwierdz: (t, tr, tak) => UR.potwierdz(t, tr, tak), komunikatBledu, odswiez: () => pokazEkran() });
    },
  }, ['ustawienia', 'Ustawienia']));

  /* Ustawienia (decyzja właściciela 10.12, pkt 5 — jak Ustawienia w Panelu): Moje konto (kto, zapisy czekające, Zmień hasło, Wyloguj);
     Ludzie — „Urlopy zespołu” (Lider Utrzymania Ruchu, Kierownik zakładu, Menedżer); Zakład — skrót do Ustawień Panelu (Menedżer). */
  UR.ekran('ustawienia', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      global.HalaKonto.ekranUstawien(el, hala, { aplikacja: 'ur', kody: true, komunikat: (t, r) => UR.komunikat(t, r), wyloguj,
        konto: global.HalaKonto.ekranKonta ? { adres: '#konto' } : null,   // 22.12: wiersz „Moje konto” ze strzałką (stara kopia konto.js — dawna karta)
        grupy: [
          { tytul: 'Ludzie', pozycje: global.Hala.mozeUrlopyZespolu(hala.pracownik) ? [{ tekst: 'Urlopy zespołu', ikona: 'urlop', adres: '#urlopy' }] : [] },
          { tytul: 'Więcej ustawień', pozycje: global.Hala.skrotyDoPanelu(hala.pracownik).map(s => ({ tekst: s.tekst, ikona: s.ikona || 'ustawienia', adres: s.adres })) },
        ] });
    },
  }));
  /* Moje konto (22.12, właściciel: wiersz „Moje konto” ze strzałką wszędzie — jak Zakład i Strefa): osobny ekran z powrotem „Ustawienia” (powrót);
     z Ustawień powrót do „Więcej” jak dotąd — bez dwóch linków powrotu naraz. */
  UR.ekran('konto', zPowrotem({
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.HalaKonto.ekranKonta) { UR.idz('ustawienia'); return; }
      global.HalaKonto.ekranKonta(el, hala, { aplikacja: 'ur', komunikat: (t, r) => UR.komunikat(t, r), wyloguj });
    },
  }, ['ustawienia', 'Ustawienia']));

  // 21.12 (właściciel, „wszędzie jak w Strefie”: Pulpit + 3 + Więcej): KPI (menu `.w-wiecej`) na telefonie jest tu, na górze listy, z ikoną z menu.
  // STYL-GK §8: Plan (menu `.w-wiecej`) jest na telefonie tylko tutaj (dolny pasek: najwyżej 4 ekrany + Więcej); #plan działa jak dawniej.
  /* Przegląd Panelu GK 15.12 (B4): Statystyki i Plan mają w „Więcej” tę samą nazwę co w menu („Statystyki”, „Przeglądy: plan” — STYL-GK §8:
     podpis = pozycja menu) i są tu tylko na telefonie (.tylko-telefon); na komputerze stoją w menu bocznym, więc „Więcej” ich nie powtarza. */
  /* K-H10 (wybór właściciela 2026-12-07): każda pozycja „Więcej” ma małą ikonę z lewej — te same ikony dla tych samych pozycji co w
     GK Produkcja i GK Kontrola Jakości (Moje zgłoszenia, Moje wyniki, Nie wysłane, Ustawienia). Ikonę dokładamy po narysowaniu
     wg adresu pozycji (część po #), więc sama lista zostaje listą zwykłych linków. */
  const IKONY_WIECEJ = { liczniki: 'narzedzia', kpi: 'kpi', plan: 'plan', zgloszenia: 'awaria', wyniki: 'trend', odrzucone: 'poczta', ustawienia: 'ustawienia' };
  UR.ekran('wiecej', {
    rysuj(el) {
      el.innerHTML = `<h1>Więcej</h1>
        <nav class="menu">
          <a class="przycisk tylko-telefon" href="#wyniki" data-kpi>KPI</a>
          <a class="przycisk" href="#liczniki">Liczniki maszyn (motogodziny, cykle)</a>
          ${W.planWWiecej(hala.pracownik, document.documentElement.classList.contains('gk-powloka-menu')) ? '<a class="przycisk tylko-telefon" href="#plan">Przeglądy: plan</a>' : ''}
          <a class="przycisk" href="#zgloszenia">Moje zgłoszenia</a>
          <a class="przycisk" href="#ustawienia">Ustawienia</a>
        </nav>
        <div data-stopka></div>`;
      for (const a of el.querySelectorAll('.menu .przycisk')) a.insertAdjacentHTML('afterbegin', UR.ik(a.hasAttribute('data-kpi') ? 'licznik' : (IKONY_WIECEJ[(a.getAttribute('href') || '').split('#')[1]] || 'wiecej'), 20));
      // 2026-12-10: Kody QR aplikacji, Instrukcja i wersja (dawniej w koncie) — na dole „Więcej”; od przeglądu spójności 10.12 jako zwykłe
      // pozycje listy (z własnymi ikonami — dlatego po pętli ikon), pod listą sama wersja.
      global.HalaKonto.stopkaWiecej(el.querySelector('[data-stopka]'), hala, { lista: el.querySelector('.menu'), aplikacja: 'ur', instrukcja: 'instrukcja.html', kody: true });
    },
  });

  // ------------------------------------------------------------ start

  hala.na('zmiana', () => UR.odswiez());
  hala.na('slowniki', () => UR.odswiez());
  hala.na('sesja', pokazSesje);
  hala.na('polaczenie', rysujPasek);
  /* „Nie wysłane” nie przerysowuje się przy każdym zdarzeniu (czyta IndexedDB) — ale nowe odrzucenie, „Spróbuj ponownie” z innego
     miejsca albo opróżniona kolejka zmieniają listę: wtedy (tylko przy zmianie liczby odrzuconych) czytamy ją od nowa. */
  hala.na('kolejka', k => {
    const zmiana = pasekPolaczenia.ustawKolejke(k);      // zapisuje stan kolejki i rysuje pasek; true = inna liczba odrzuconych
    if (zmiana && hala.zalogowany() && UR.biezacy && UR.biezacy.nazwa === 'odrzucone') pokazEkran();
  });
  /* Opis naprawy nie może przepaść: brudnopis „Zakończ naprawę” kasujemy, gdy zdarzenie jest w kolejce,
     a hub może je potem odrzucić albo zapisać bez skutku (ktoś zamknął awarię wcześniej). Wtedy wraca
     do brudnopisu — mechanik zobaczy go przy następnym „Zakończ” (błąd z przeglądu kodu). */
  function zachowajOpisNaprawy(zd) {
    if (!zd || zd.typ !== 'awaria.zakonczona_ur') return false;
    const d = zd.dane || {};
    hala.brudnopis.zapisz(`zakonczenie:${zd.obiekt}`, { gotowe: [], dopisek: d.opis_naprawy || '', typ_usterki: d.typ_usterki || '',
                                                       czesci: d.czesci || '', zdjecia: d.zdjecia || [] });
    return true;
  }
  /* Właściciel 2026-12-14: o odrzuconym zapisie dowiaduje się tylko autor na swoim telefonie — jeden krótki dymek (Hala.ZAPIS_NIE_WSZEDL),
     bez powodu i bez licznika; zapis przekazany za kogoś (D78) — nic. Opis naprawy i tak wraca do brudnopisu, żeby dało się zrobić jeszcze raz. */
  hala.na('odrzucone', e => {
    const zachowany = zachowajOpisNaprawy(e.zdarzenie);
    if (!hala.mojZapis(e)) return;
    UR.brzeczyk.blad();
    UR.komunikat(`${Hala.ZAPIS_NIE_WSZEDL}.${zachowany ? ' Opis naprawy zachowany.' : ''}`, 'alarm');
  });
  /* Konflikt (KONTRAKT §5.2): hub zapisał, ale stan się nie zmienił — najczęściej drugi mechanik
     był szybszy. Stan po nim dociąga synchronizacja, więc komunikat składamy chwilę później. */
  hala.na('konflikt', e => {
    if (!hala.mojZapis(e)) return;                 // 14.12: tylko autor na swoim telefonie
    const { zdarzenie, uwaga } = e;
    // Przegląd z planu, który już jest (drugi generator) — to nie sprawa człowieka.
    if (zdarzenie && zdarzenie.typ === 'przeglad.zaplanowany') return;
    setTimeout(() => {
      const spec = hala.kontrakt && hala.kontrakt.zdarzenia[zdarzenie.typ];
      const ob = spec ? hala.obiekt(spec.obiekt, zdarzenie.obiekt) : null;
      const tekst = (W.komunikatKonfliktu(zdarzenie, ob, UR.kontekst()) || `Zapisane, ale bez zmiany stanu: ${uwaga}`) +
        (zachowajOpisNaprawy(zdarzenie) ? ' Opis naprawy zachowany.' : '');
      UR.brzeczyk.blad();
      UR.komunikat(tekst, 'uwaga');
      UR.odswiez('wymus');
    }, 800);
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
    global.HalaNaglowek.zamontuj(hala, { zrodla: () => {
      const k = UR.kontekst();
      const przeglady = W.listaPrzegladow(Object.assign({ przeglady: hala.obiekty('przeglad'), filtr: 'wszystkie' }, k));
      return [
        ...global.HalaZlecenia.wierszeDla(hala, { dzial: 'ur' }).map(z => ({ grupa: 'Zadania', tytul: `${z.numer} · ${z.tytul}`,
          opis: [z.maszyna, z.dlaKogo, z.zlecil].filter(Boolean).join(' · '), znacznik: z.etykieta, szukaj: z.opis,
          otworz: () => { UR.idz('zlecenia'); global.HalaNaglowek.zaznacz(z.id); } })),
        // 20.12 (decyzja właściciela): wynik awarii i przeglądu otwiera kartę (dawniej listę), a dokładny kod maszyny z jednym wynikiem —
        // od razu kartę (opcja dokladny, wspolne/naglowek.js).
        ...W.pozycjeSzukania(W.listaAwarii(Object.assign({ awarie: hala.obiekty('awaria') }, k)), Object.values(przeglady).flat())
          .map(p => Object.assign(p, { otworz: () => UR.idz(p.adres) })),
      ];
    },
    dokladny: fraza => !!W.kodMaszynyZFrazy(fraza, hala.slowniki),
    // 2026-12-10: dzwonek „Powiadomienia” — lista i ustawienia (dawniej w oknie konta).
    powiadomienia: { opis: 'Awarie (dzwonek alarmowy) i zadania od kierownika — dźwięk i wibracja także przy aplikacji w tle.', lokalne: true,
                     komunikat: (t, r) => UR.komunikat(t, r), idz: w => UR.idz(String(w.adres || 'zlecenia').replace(/^#/, '')) } });
    setTimeout(rysujPasek, LASKA_MS + 500);
    // Liczniki przestoju co sekundę (tylko liczby), pełne przerysowanie co minutę (opóźnienia przeglądów).
    setInterval(() => {
      if (!hala.zalogowany()) return;
      const teraz = hala.teraz();
      for (const e of document.querySelectorAll('[data-od]')) {
        const od = +e.dataset.od;
        if (od) e.textContent = Hala.formatLicznika(teraz - od);
      }
    }, 1000);
    setInterval(() => { rysujNaglowek(); rysujPlakietki(); UR.odswiez(); }, 60000);
    // Nowa wersja: odświeża sama, ale nie przy otwartym oknie ani formularzu (aktualizacja.js).
    global.HalaAktualizacja.pilnuj({ komunikat: UR.komunikat, zajety: () => !!(UR.biezacy && UR.biezacy.def.formularz) });
  });
})(window);
