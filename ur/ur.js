/* Aplikacja Utrzymania Ruchu — rdzeń: logowanie, pasek połączenia, nawigacja,
   wspólne klocki ekranów (okna, komunikaty, zdjęcia, skaner) i powiadomienia.

   Całą łączność, pracę bez sieci i pamięć w telefonie daje hala.js. Tu jest
   tylko: zaloguj → słuchaj zmian → narysuj ekran z adresu (#awarie, #awaria/<id>…).
   Co pokazać, liczy widok.js (URWidok). Ekrany rejestrują się w UR.ekrany z osobnych
   plików (awarie.js, przeglady.js, kpi.js, plan.js), a start rusza po ich wczytaniu.
   Wzór: kj/web/kj.js — ten sam układ, żeby kto zna KJ, znał UR.                  */

(function (global) {
  'use strict';

  const W = global.URWidok;
  const $ = id => document.getElementById(id);
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 30 dni: KPI z telefonu (instrukcja §5) i „zrealizowane ostatnio” w przeglądach.
  const hala = global.Hala.utworz({ aplikacja: 'ur', typy: ['awaria', 'przeglad', 'licznik_maszyny', 'zlecenie', 'zgloszenie'], dni: 30 });

  const UR = global.UR = { hala, W, $, esc, ekrany: {}, biezacy: null,
    ik: (nazwa, rozmiar) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar) ? `<span class="ik">${global.GKIkony.html(nazwa, rozmiar)}</span>` : '') };   // ikona liniowa z gk-ikony.js w <span class="ik">

  // ------------------------------------------------------------ kto i co może

  UR.ja = () => (hala.pracownik ? hala.pracownik.id : null);
  UR.mozna = (typ, slownik) => W.mozna(hala.kontrakt, hala.pracownik, typ, slownik);
  // Plan przeglądów: lider Utrzymania Ruchu (UI etap 2) — jedna reguła w widok.js (W.kierownikUR, testowana).
  UR.kierownikUR = () => W.kierownikUR(hala.pracownik);
  // R3 (2026-11-09): KPI i CSV tylko kierownik zakładu i administrator (W.mozeKpi) — nie lider Utrzymania Ruchu ani mechanik.
  UR.mozeKpi = () => W.mozeKpi(hala.pracownik);
  UR.stale = () => (hala.kontrakt && hala.kontrakt.stale) || {};
  UR.kontekst = () => ({ slowniki: hala.slowniki, pracownicy: hala.pracownicy, stale: UR.stale(), teraz: hala.teraz(),
                         ja: UR.ja(), kontrakt: hala.kontrakt, pracownik: hala.pracownik });

  /* Adresy rozszerzenia UR (/api/v1/ur/…: KPI za długie okresy, generator planu) — publiczne hala.zapytaj (prośba
     2026-09-25-ur-zapytanie-rozszerzenia.md spełniona; zapasowe przejście przez wewnętrzne api klienta usunięte
     w audycie 2026-10-12). Bez sieci rzuca błąd jak każde zapytanie.                                              */
  UR.zapytaj = (metoda, sciezka, cialo) => hala.zapytaj(metoda, sciezka, cialo);

  // ------------------------------------------------------------ komunikaty i okna

  let komunikatZegar = null;
  /* rodzaj: ok (zielony) | alarm (czerwony) | uwaga (żółty) | bez rodzaju — ciemny, informacja. Wygląd w hala.css. */
  UR.komunikat = (tekst, rodzaj) => {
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
        if (blad) { const b = f.querySelector('.blad'); b.textContent = blad; b.hidden = false; b.scrollIntoView({ block: 'nearest' }); return; }
      }
      zamknij(p ? { wartosc: p.wartosc, dane: new FormData(f), form: f } : null);
    });
    // Komunikat walidacji znika, gdy człowiek zaczyna poprawiać (inaczej wisiał do następnego kliknięcia).
    for (const zd of ['input', 'change']) f.addEventListener(zd, () => { const b = f.querySelector('.blad'); if (b && !b.hidden) b.hidden = true; });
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
    catch (e) { UR.komunikat(e.message || 'Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.', 'alarm'); r(null); }
  });
  // Anulowanie wyboru pliku nie wysyła 'change' — bez 'cancel' obietnica wisiałaby do następnego zdjęcia.
  $('plik-zdjecia').addEventListener('cancel', () => { const r = wyborZdjecia; wyborZdjecia = null; if (r) r(null); });
  UR.zrobZdjecie = () => new Promise(ok => {
    if (wyborZdjecia) wyborZdjecia(null);
    wyborZdjecia = ok;
    $('plik-zdjecia').click();
  });

  UR.miniatury = (ids, usuwalne) => (ids || []).map(id =>
    `<figure class="miniatura"><img data-plik="${esc(id)}" alt="Zdjęcie">${usuwalne
      ? `<button type="button" class="usun-zdjecie" data-usun-zdjecie="${esc(id)}" aria-label="Usuń zdjęcie">${UR.ik('zamknij', 18)}</button>` : ''}</figure>`).join('');
  UR.wypelnijZdjecia = async kontener => {
    for (const img of (kontener || document).querySelectorAll('img[data-plik]:not([src])')) {
      try { img.src = await hala.adresPliku(img.dataset.plik); } catch (e) { /* bez podglądu */ }
    }
  };

  /* Pole zdjęć w formularzu: <div class="zdjecia" data-zdjecia="klucz"> z miniaturami i „+ Zdjęcie”.
     Ids trzyma ukryte pole (JSON), więc przechodzą przez FormData i brudnopis jak tekst.  */
  UR.poleZdjec = (nazwa, ids) => `<div class="zdjecia" data-zdjecia="${esc(nazwa)}">${UR.miniatury(ids, true)}
      <button type="button" class="zrob-zdjecie" data-dodaj-zdjecie><span class="ikona" aria-hidden="true">${window.GKIkony ? GKIkony.html('aparat', 28) : ''}</span>Zdjęcie</button>
      <input type="hidden" name="${esc(nazwa)}" value="${esc(JSON.stringify(ids || []))}"></div>`;
  UR.zdjeciaZ = (dane, nazwa) => { try { return JSON.parse(dane.get(nazwa) || '[]'); } catch (e) { return []; } };
  document.addEventListener('click', async ev => {
    const dodaj = ev.target.closest && ev.target.closest('[data-dodaj-zdjecie]');
    const usun = ev.target.closest && ev.target.closest('[data-usun-zdjecie]');
    const pole = (dodaj || usun) && (dodaj || usun).closest('[data-zdjecia]');
    if (!pole) {
      const img = ev.target.closest && ev.target.closest('figure.miniatura img');
      if (img && img.src && !$('okno').open) UR.okno({ tytul: 'Zdjęcie', tresc: `<img class="podglad-zdjecia" src="${esc(img.src)}" alt="Zdjęcie">` });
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

  UR.skanuj = async (tytul, podpowiedz) => {
    if (!global.HalaSkaner) { UR.komunikat('Brak skanera. Odśwież aplikację.', 'alarm'); return null; }
    return global.HalaSkaner.skanuj({ tytul, podpowiedz });
  };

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
     dlatego baner „Dźwięk wyłączony — włącz” (HalaDzwieki.pasek).                          */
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
      if (lista.length === 1) { UR.powiadomienia.pokaz(lista[0]); UR.komunikat(lista[0].tytul, pilna ? 'alarm' : 'uwaga'); }
      else {
        UR.powiadomienia.pokaz({ tytul: `Nowe awarie: ${lista.length}`, tresc: lista.map(x => x.tytul).join(' · '), pilna, obiekt: '' });
        UR.komunikat(`Nowe awarie: ${lista.length}`, pilna ? 'alarm' : 'uwaga');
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
     karcie checklisty w Zleceniach (to samo zdarzenie zlecenie.przyjete co „Biorę”); tylko nieprzyjęta checklista tego działu bez cudzego wykonawcy. */
  const przyjmijChecklisty = z => {
    const o = hala.obiekt('zlecenie', z.id), d = (o && o.dane) || {}, role = (hala.pracownik && hala.pracownik.role) || [];
    return !!o && d.dzial === 'ur' && !d.przyjal && role.some(r => ['mechanik', 'kierownik_ur'].includes(r))
      && !(d.wykonawca && d.wykonawca !== (hala.pracownik || {}).id);
  };
  UR.ekran('zlecenia', { rysuj: el => global.HalaZlecenia.rysuj(el, hala, { dzial: 'ur', komunikat: t => UR.komunikat(t, 'ok'), przyjmijChecklisty }) });
  // D5 (właściciel 2026-11-17): Pulpit = ekran startowy (pusty adres) — kafelki liczb jak w Panelu, tylko niezerowe, klik → lista.
  // Dotychczasowe ekrany i adresy (#awarie, #przeglady, #awaria/<id> z powiadomień) działają bez zmian.
  UR.ekran('pulpit', {
    rysuj(el) {
      const k = UR.kontekst();
      const p = W.pulpit({ przeglady: hala.obiekty('przeglad'), awarie: hala.obiekty('awaria'), zlecenia: global.HalaZlecenia.doZrobienia(hala, { dzial: 'ur' }),
                           slowniki: hala.slowniki, pracownicy: hala.pracownicy, teraz: k.teraz, ja: k.ja });
      el.innerHTML = `<h1>Pulpit</h1>` + (p.spokoj ? `<p class="spokoj pusto ok">${UR.ik('haczyk', 18)}Wszystko w porządku — nic nie czeka</p>`
        : `<div class="hala-kafelki pulpit-kafelki">${p.kafelki.map(x => `<a class="${esc(x.klasa)}" href="${esc(x.adres)}" data-kafel="${esc(x.kod)}"><span class="etykieta">${esc(x.etykieta)}</span><b>${x.liczba}</b></a>`).join('')}</div>`);
    },
  });
  // D56: „Skanuj” na wierzchu każdego ekranu — skan maszyny → zadanie, awaria albo nieprawidłowość.
  if (global.HalaDzialania) global.HalaDzialania.przyciskSkanu(hala, { zlecenia: () => ({ dzial: 'ur' }), otworzZlecenia: () => UR.idz('zlecenia'),
                                                                        komunikat: t => UR.komunikat(t, 'ok') });
  // Awarie UR gra samo (brzęczyk z paczką powiadomień) — wspólny moduł tylko gong pilnych zleceń (D55).
  global.HalaZlecenia.sledz(hala, () => ({ dzial: 'ur' }), (z, o) => UR.komunikat(global.HalaZlecenia.opisPowiadomienia(z, o)), { awarie: false });
  UR.idz = adres => { if (location.hash !== '#' + adres) location.hash = adres; else pokazEkran(); };

  // #awaria/<id> bez tej awarii w telefonie (np. dotknięty push przed synchronizacją) → lista (URWidok.ekranZAdresu).
  const adres = () => W.ekranZAdresu(location.hash, Object.keys(UR.ekrany), id => !!hala.obiekt('awaria', id));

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

  function rysujNaglowek() {
    const z = hala.zmianaTeraz();
    // D64: „Poza zmianą” jak w Liderze; w nagłówku sama ikona konta (STYL-GK §3) — imię tylko w menu na komputerze.
    $('zmiana').innerHTML = z ? `<b>${esc(z.nazwa)}</b> <span>${esc(W.godzina(z.od))}–${esc(W.godzina(z.do))}</span>` : '<span>Poza zmianą</span>';
    $('menu-kto').textContent = hala.pracownik ? hala.pracownik.nazwa : '';   // nagłówek menu na komputerze, jak w Panelu Zarządczym SP
    $('menu-rola').textContent = hala.pracownik ? global.Hala.nazwaRoliMenu(hala.pracownik, hala.kontrakt, 'ur') : '';   // 2026-11-23: rola pod imieniem, program stały
  }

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
    if (e.kod === 403) return 'To konto nie ma dostępu do GK Utrzymanie Ruchu. Zaloguj się kontem Pracownika albo Lidera Utrzymania Ruchu.';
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
  // Skan karty aparatem wpisuje identyfikator i przenosi do pola hasła — nie loguje od razu (D24).
  $('skanuj-karte').addEventListener('click', async () => {
    const t = await UR.skanuj('Zeskanuj identyfikator', 'Albo wpisz numer karty');
    if (!t) return;
    $('identyfikator').value = t.replace(/^HALA:P:/i, '');
    poleSekretu.odswiez();
    $('pin').focus();
  });

  async function wyloguj() {
    const k = hala.stanKolejki().moje;
    if (k && !(await UR.potwierdz('Wylogować?', `Czeka na wysłanie: ${k}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    await hala.wyloguj();
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);   // stopka menu na komputerze, jak w GK Trasy
  /* „Moje konto” (ikona osoby w nagłówku, STYL-GK §3): wspólne okno z ../wspolne/konto.js — imię i nazwisko, Wygląd, Zmień hasło,
     dane w tym urządzeniu, wersja, Wyloguj. Wcześniej goły „Wyloguj” w nagłówku, a Motyw pod „Więcej”. */
  /* D64: powiadomienia i „Sprawdź dźwięk” w Moim koncie — to samo miejsce co w Panelu i Liderze (wcześniej „Więcej”). */
  $('konto').addEventListener('click', () => global.HalaKonto.mojeKonto(hala, {
    aplikacja: 'ur', komunikat: (t, r) => UR.komunikat(t, r), wyloguj, odrzucone: () => UR.idz('odrzucone'), instrukcja: 'instrukcja.html',
    dodatki: el => {
      // „Sprawdź dźwięki” jest teraz we wspólnej sekcji Powiadomienia (konto.js) — ten sam przycisk w każdej aplikacji.
      el.innerHTML = '<div data-powiadomienia></div>';
      global.HalaKonto.powiadomienia(el.querySelector('[data-powiadomienia]'), hala, {
        opis: 'Awarie (dzwonek alarmowy) i zlecenia od kierownika — dźwięk i wibracja także przy aplikacji w tle.', lokalne: true,
        komunikat: (t, r) => UR.komunikat(t, r) });
    } }));

  function pokazSesje() {
    const z = hala.zalogowany();
    if (!z) { clearInterval(mruganie); document.title = TYTUL; }      // po „Wyjdź” tytuł nie woła już o awarie
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    document.body.classList.toggle('kierownik-ur', z && UR.kierownikUR());
    document.body.classList.toggle('kpi-ur', z && UR.mozeKpi());
    rysujPasek();
    if (z) { rysujNaglowek(); rysujPlakietki(); pokazEkran(); } else if (global.matchMedia && global.matchMedia('(pointer: fine)').matches) { setTimeout(() => $('identyfikator').focus(), 0); }   // na telefonie fokus = klawiatura zasłania pół ekranu
  }

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  let kolejka = { oczekuje: 0, moje: 0, odrzucone: 0 };
  const START = Date.now(), LASKA_MS = 5000;

  function rysujPasek() {
    const p = hala.polaczenie, pasek = $('pasek');
    // Tuż po otwarciu strumień dopiero się łączy — bez okresu łaski każde odświeżenie mignęłoby „Brak sieci”.
    const laska = Date.now() - START < LASKA_MS && p.online && !p.blad;
    // D64: wspólne słowa Lidera, UR i KJ (Hala.pasekPolaczenia); tylko zapisy zalogowanej osoby (moje).
    const w = global.Hala.pasekPolaczenia({ zalogowany: hala.zalogowany(), polaczenie: p, kolejka, laska, zadzwon: 'do lidera Utrzymania Ruchu',
                                            komputer: !global.matchMedia('(max-width: 820px)').matches });
    pasek.className = 'hala-polaczenie ' + w.klasa;
    pasek.textContent = w.tekst;
    pasek.disabled = !(kolejka.odrzucone || kolejka.plikiOdrzucone);
  }
  $('pasek').addEventListener('click', () => { if (kolejka.odrzucone || kolejka.plikiOdrzucone) UR.idz('odrzucone'); });
  UR.online = () => !!hala.polaczenie.strumien || !!(hala.polaczenie.dociaganie && !hala.polaczenie.blad) || (hala.polaczenie.online && !hala.polaczenie.blad);

  // „Nie wysłane” = zapisy odrzucone przez serwer (na ekranie nie „hub” — tak mówią ludzie): nic nie znika samo — człowiek czyta powód i decyduje (KONTRAKT §5.2).
  UR.ekran('odrzucone', {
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
    odswiez() { /* lista czyta IndexedDB — przerysowanie na każde zdarzenie migałoby */ },
  });
  // „Spróbuj ponownie” przy zapisie i zdjęciu (etap 3) — wspólny kolejka-ui.js; po akcji lista czyta IndexedDB od nowa.
  global.HalaKolejkaUI.podlacz(document, hala, { odswiez: () => pokazEkran(), komunikat: (t, r) => UR.komunikat(t, r === 'ok' ? 'ok' : 'alarm') });
  document.addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('[data-usun-odrzucone]');
    if (!b) return;
    if (!(await UR.potwierdz('Usunąć z listy?', 'Ten zapis nie trafił na serwer. Po usunięciu trzeba go wprowadzić jeszcze raz.', 'Usuń', true))) return;
    await hala.usunOdrzucone(b.dataset.usunOdrzucone);
    pokazEkran();
  });

  function opisTypu(typ) {
    const spec = hala.kontrakt && hala.kontrakt.zdarzenia[typ];
    return (spec && spec.opis) ? spec.opis.split(/[.—(]/)[0].trim() : typ;
  }


  // ------------------------------------------------------------ „Więcej”

  // Etap 6a: awarie i nieprawidłowości zgłoszone przez tę osobę, ze statusem (wspolne/dzialania.js); w menu podświetla „Więcej”.
  UR.ekran('zgloszenia', { zakladka: 'wiecej', rysuj: el => global.HalaDzialania.mojeZgloszenia(el, hala) });

  // D98: terminowość i liczba zleceń tej osoby (wspolne/wyniki.js — ten sam ekran w Liderze, KJ; w Panelu pełny raport).
  UR.ekran('wyniki', { zakladka: 'wiecej', rysuj: el => global.HalaWyniki.rysuj(el, hala, { tryb: 'moje', klucz: 'ur-wyniki', tytul: 'Moje wyniki' }) });

  /* Urlopy zespołu (właściciel 2026-11-26): lider UR i Menedżer wpisują urlopy tutaj — ten sam ekran co Panel → Administracja → Urlopy
     (wspolne/klient/urlopy.js). Komu wolno wpisać, pilnuje hub (R5); bez uprawnień ekran tylko to mówi. */
  UR.ekran('urlopy', {
    zakladka: 'wiecej',
    rysuj(el) {
      if (!global.Hala.mozeUrlopyZespolu(hala.pracownik)) { el.innerHTML = '<h1>Urlopy zespołu</h1><p class="pusto">Urlopy zespołu wpisuje Lider Utrzymania Ruchu, Kierownik zakładu albo Menedżer.</p>'; return; }
      // wspolne/urlopy.js (26.11) może nie dojść przy pierwszym starcie po wydaniu (stara kopia strony).
      if (!global.HalaUrlopy) { el.innerHTML = '<p class="slaby">Odśwież aplikację, żeby zobaczyć urlopy zespołu.</p>'; return; }
      global.HalaUrlopy.rysuj(el, hala, { tytul: 'Urlopy zespołu', komunikat: (t, r) => UR.komunikat(t, r === 'ok' ? 'ok' : 'alarm'),
                                         potwierdz: (t, tr, tak) => UR.potwierdz(t, tr, tak), komunikatBledu, odswiez: () => pokazEkran() });
    },
  });

  // STYL-GK §8: Plan (menu `.w-wiecej`) jest na telefonie tylko tutaj (dolny pasek: najwyżej 4 ekrany + Więcej); #plan działa jak dawniej.
  UR.ekran('wiecej', {
    rysuj(el) {
      el.innerHTML = `<h1>Więcej</h1>
        <nav class="menu">
          <a class="przycisk" href="#liczniki">Liczniki maszyn (motogodziny, cykle)</a>
          ${UR.mozeKpi() ? '<a class="przycisk" href="#kpi">KPI: wskaźniki Utrzymania Ruchu</a>' : ''}
          ${UR.kierownikUR() ? '<a class="przycisk" href="#plan">Plan przeglądów: karty i harmonogram</a>' : ''}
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

  hala.na('zmiana', () => UR.odswiez());
  hala.na('slowniki', () => UR.odswiez());
  hala.na('sesja', pokazSesje);
  hala.na('polaczenie', rysujPasek);
  /* „Nie wysłane” nie przerysowuje się przy każdym zdarzeniu (czyta IndexedDB) — ale nowe odrzucenie, „Spróbuj ponownie” z innego
     miejsca albo opróżniona kolejka zmieniają listę: wtedy (tylko przy zmianie liczby odrzuconych) czytamy ją od nowa. */
  hala.na('kolejka', k => {
    const zmiana = (k.odrzucone || 0) !== (kolejka.odrzucone || 0) || (k.plikiOdrzucone || 0) !== (kolejka.plikiOdrzucone || 0);
    kolejka = k; rysujPasek();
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
  hala.na('odrzucone', ({ zdarzenie, powod }) => {
    UR.brzeczyk.blad();
    UR.komunikat(`Serwer nie przyjął zapisu: ${powod}${zachowajOpisNaprawy(zdarzenie) ? ' Opis naprawy zachowany.' : ''}`, 'alarm');
  });
  /* Konflikt (KONTRAKT §5.2): hub zapisał, ale stan się nie zmienił — najczęściej drugi mechanik
     był szybszy. Stan po nim dociąga synchronizacja, więc komunikat składamy chwilę później. */
  hala.na('konflikt', ({ zdarzenie, uwaga }) => {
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
    if (global.HalaDzwieki) global.HalaDzwieki.pasek(hala);
    global.HalaNaglowek.zamontuj(hala, { zrodla: () => {
      const k = UR.kontekst();
      const przeglady = W.listaPrzegladow(Object.assign({ przeglady: hala.obiekty('przeglad'), filtr: 'wszystkie' }, k));
      return [
        ...global.HalaZlecenia.wierszeDla(hala, { dzial: 'ur' }).map(z => ({ grupa: 'Zlecenia', tytul: `${z.numer} · ${z.tytul}`,
          opis: [z.maszyna, z.dlaKogo, z.zlecil].filter(Boolean).join(' · '), znacznik: z.etykieta, szukaj: z.opis,
          otworz: () => { UR.idz('zlecenia'); global.HalaNaglowek.zaznacz(z.id); } })),
        ...W.listaAwarii(Object.assign({ awarie: hala.obiekty('awaria') }, k)).map(a => ({ grupa: 'Awarie', tytul: `${a.numer} · ${a.maszynaNazwa}`,
          opis: [a.liniaNazwa, a.priorytetNazwa, a.mechanikNazwa].filter(Boolean).join(' · '), znacznik: a.etykieta, szukaj: a.opis, otworz: () => UR.idz('awarie') })),
        ...Object.values(przeglady).flat().map(p => ({ grupa: 'Przeglądy', tytul: `${p.numer} · ${p.maszynaNazwa}`,
          opis: [p.kartaNazwa, p.mechanikNazwa].filter(Boolean).join(' · '), znacznik: p.etykieta, otworz: () => UR.idz('przeglady') })),
      ];
    } });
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
