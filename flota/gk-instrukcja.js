/* gk-instrukcja.js — Instrukcja zależna od uprawnień i okno „Co nowego” (decyzje właściciela 16.12.2026).

   Źródło: hub `wspolne/klient/gk-instrukcja.js` (+ `gk-instrukcja.css`); GK Trasy (Panel Zarządczy SP) i GK Flota mają kopie 1:1
   w `web/` (pilnuje `.github/spojnosc.py`). Zmieniaj tylko tu i kopiuj.

   Dwie części:

   1. GKInstrukcja — strona `instrukcja.html` aplikacji (`<body data-instrukcja="panel">`, start sam po załadowaniu):
      - sekcje i akapity z `data-dla="rola1 rola2"` widać tylko osobie z jedną z tych ról (brak atrybutu = wszyscy);
        role osoby zapisuje aplikacja (GKCoNowego.start) w kluczu `hala.instrukcja.role.<aplikacja>`; `?dla=a,b` w adresie
        nadpisuje je (zrzuty i testy). Gdy ról nie ma (instrukcja otwarta bez logowania) — cała treść z dopiskiem.
        To TYLKO pokazywanie: uprawnienia egzekwuje serwer.
      - `[data-legenda-kolory]` — wspólna legenda kolorów (STYL-GK §1b) z próbkami pigułek na tokenach aplikacji;
      - `[data-pobierz-pdf]` — okno druku tej samej, przefiltrowanej treści („Zapisz jako PDF”);
      - `[data-co-nowego="co-nowego.json"]` — historia „Co nowego”, filtrowana tymi samymi rolami;
      - `figure[data-zrzut="nazwa"]` — miejsce na mały zrzut; widać je dopiero, gdy `zrzuty/zrzuty.json` (pisze go skrypt
        zrzutów) wymienia tę nazwę — bez pliku nie ma pustych ramek ani zapytań o brakujące obrazki.

   2. GKCoNowego — w aplikacji, po zalogowaniu:
        GKCoNowego.start({ aplikacja: 'panel', konto: id, role: ['kierownik', 'admin'], plik: 'co-nowego.json' })
        GKCoNowego.zHala(hala, { aplikacja: 'panel' })      // aplikacje hali: role i konto z hala.pracownik
      Pokazuje RAZ okno z najnowszym wpisem (3–5 punktów tylko dla ról osoby). Osoba bez pasujących punktów okna nie widzi.
      „Przeczytane” w nowym kluczu `hala.co-nowego.<aplikacja>.<konto>` (id wpisu) — istniejących kluczy nie ruszamy.

   Plik co-nowego.json: { "wpisy": [ { "id": "2026.12.16", "data": "2026-12-16", "tytul": "…", "okno": true,
                                       "punkty": [ { "tekst": "…", "dla": ["biuro", "admin"] } ] } ] }
   „dla” puste albo brak = wszyscy. "okno": false — wpis tylko w historii (poprawki, drobny wygląd). Najnowszy wpis = największe id.
   Klucze localStorage z przedrostkiem „hala.” (t_dostep.py → WspolneZrodlo: na Pages programy GK dzielą jeden localStorage). */
(function (global) {
  'use strict';

  const NAJWIECEJ_PUNKTOW = 5;

  function lsx() { try { return global.localStorage || null; } catch (e) { return null; } }
  function czytaj(k) { const ls = lsx(); try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } }
  function zapisz(k, w) { const ls = lsx(); try { if (ls) ls.setItem(k, w); } catch (e) { /* pełna pamięć albo tryb prywatny */ } }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* Role zapisuje się małymi literami, bez powtórzeń. */
  function normujRole(role) {
    const w = [];
    for (const r of [].concat(role || [])) {
      const x = String(r == null ? '' : r).trim().toLowerCase();
      if (x && w.indexOf(x) < 0) w.push(x);
    }
    return w;
  }

  /* „biuro admin” / „biuro,admin” / ['biuro'] → lista ról. */
  function rozbijDla(dla) {
    if (Array.isArray(dla)) return normujRole(dla);
    return normujRole(String(dla == null ? '' : dla).split(/[\s,;]+/));
  }

  /* Czy treść z „dla” jest dla osoby z rolami `role`. Puste „dla” (albo „wszyscy”) — dla każdego.
     role === null — nie wiemy, kto to (instrukcja bez logowania): pokazujemy wszystko. */
  function pasuje(dla, role) {
    const d = rozbijDla(dla);
    if (!d.length || d.indexOf('wszyscy') >= 0) return true;
    if (role == null) return true;
    const r = normujRole(role);
    return d.some(x => r.indexOf(x) >= 0);
  }

  /* --------------------------------------------------------------- dane „Co nowego” (czyste funkcje — testy w Node) */

  function wpisy(dane) {
    const lista = (dane && Array.isArray(dane.wpisy)) ? dane.wpisy.filter(w => w && w.id) : [];
    return lista.slice().sort((a, b) => String(b.id).localeCompare(String(a.id)));
  }

  function punktyDla(wpis, role) {
    return ((wpis && wpis.punkty) || []).filter(p => p && p.tekst && pasuje(p.dla, role));
  }

  /* Tytuł wpisu opisuje jego punkty dla wybranych ról (np. „Prezes we wszystkich modułach, magazyn według zmian”). Osoba, która z wpisu
     widzi tylko punkty ogólne (bez „dla”), dostaje sam dzień, bez cudzego tytułu (audyt po aktualizacji 2, 18.12). Bez ról (instrukcja bez
     logowania) i we wpisie z samymi punktami ogólnymi tytuł zostaje. */
  function tytulDla(wpis, punkty, role) {
    if (!wpis || !wpis.tytul) return '';
    const ogolny = p => { const d = rozbijDla(p && p.dla); return !d.length || d.indexOf('wszyscy') >= 0; };
    if (role == null || ((wpis.punkty || []).every(ogolny)) || punkty.some(p => !ogolny(p))) return wpis.tytul;
    return '';
  }

  /* Co pokazać w oknie: { id, tytul, data, punkty } albo null (nic nowego, już przeczytane, nic dla tych ról).
     Okno tylko z NAJNOWSZYM wpisem z oknem — starsze są w historii w Instrukcji. */
  function doOkna(dane, role, przeczytane) {
    const w = wpisy(dane).filter(x => x.okno !== false)[0];
    if (!w || String(w.id) === String(przeczytane || '')) return null;
    const p = punktyDla(w, normujRole(role)).slice(0, NAJWIECEJ_PUNKTOW);
    if (!p.length) return { id: String(w.id), tytul: w.tytul || '', data: w.data || '', punkty: [] };
    return { id: String(w.id), tytul: tytulDla(w, p, role), data: w.data || '', punkty: p };
  }

  /* Historia do Instrukcji: wszystkie wpisy (najnowsze pierwsze), w każdym tylko punkty dla ról; puste wpisy znikają. */
  function historia(dane, role) {
    return wpisy(dane).map(w => { const p = punktyDla(w, role); return { id: String(w.id), tytul: tytulDla(w, p, role), data: w.data || '', punkty: p }; })
      .filter(w => w.punkty.length);
  }

  /* „2026-12-16” → „16.12.2026” (STYL-GK §1d.6: w historii rok zostaje — wpisy są z różnych lat). */
  function dataPL(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
  }

  /* --------------------------------------------------------------- arkusz (dołączany sam, obok tego pliku) */

  function dolaczArkusz() {
    const d = global.document;
    if (!d || d.querySelector('link[data-gk-instrukcja-css]')) return;
    const skrypt = d.currentScript || [...d.querySelectorAll('script[src]')].find(s => /gk-instrukcja\.js(\?|$)/.test(s.getAttribute('src') || ''));
    if (!skrypt) return;
    const l = d.createElement('link');
    l.rel = 'stylesheet';
    // Stempel wersji (?v=…) zostaje — ten sam adres co reszta plików tej wersji aplikacji.
    l.href = skrypt.getAttribute('src').replace(/gk-instrukcja\.js(?=\?|$)/, 'gk-instrukcja.css');
    l.setAttribute('data-gk-instrukcja-css', '');
    d.head.appendChild(l);
  }

  function ikona(nazwa, r) { return global.GKIkony ? global.GKIkony.html(nazwa, r || 20) : ''; }

  /* --------------------------------------------------------------- 1. strona instrukcji */

  const KOLORY = [
    ['akcja', 'Pomarańczowy', 'Akcja — zrób to', 'Główny przycisk ekranu i wybrana pozycja menu. Pomarańczowy nigdy nie oznacza stanu.'],
    ['pilne', 'Czerwony', 'Pilne', 'Po terminie, zaległe, nieudane, odrzucone, wynik poniżej 80 %.'],
    ['uwaga', 'Żółty', 'Czeka na decyzję', 'Do odbioru, do zatwierdzenia, do zaplanowania, termin blisko.'],
    ['w-toku', 'Niebieski', 'W toku', 'Przyjęte, w drodze, na miejscu, w naprawie, w pracy.'],
    ['zrobione', 'Zielony', 'Zrobione', 'Odebrane, zatwierdzone, przyjęte przez biuro, cel osiągnięty.'],
    ['zaplanowane', 'Szary', 'Zaplanowane', 'Zaplanowane, oczekuje, wyłączone, odwołane, zero.'],
    ['nasze', 'Fioletowy', 'Nasze, moje', 'Moje zgłoszenie, moje wiersze, punkt w naszej lokalizacji.'],
  ];

  function legendaKolorow() {
    return `<ul class="gki-kolory">${KOLORY.map(([klasa, kolor, slowo, opis]) =>
      `<li><span class="gki-pigulka gki-${klasa}">${esc(slowo)}</span><span class="gki-kolor-opis"><b>${esc(kolor)}</b> — ${esc(opis)}</span></li>`).join('')}</ul>`
      + '<p class="gki-opis">Kolor zawsze idzie ze słowem — nie musisz go zgadywać.</p>';
  }

  function roleStrony(aplikacja) {
    const zAdresu = /[?&]dla=([^&#]*)/.exec((global.location && global.location.search) || '');
    if (zAdresu) return { role: rozbijDla(decodeURIComponent(zAdresu[1])), skad: 'adres' };
    try {
      const z = JSON.parse(czytaj('hala.instrukcja.role.' + aplikacja) || 'null');
      if (z && Array.isArray(z.role)) return { role: normujRole(z.role), skad: 'konto' };
    } catch (e) { /* uszkodzony wpis — jak bez ról */ }
    return { role: null, skad: '' };
  }

  function filtruj(korzen, role) {
    let ukryte = 0;
    for (const el of korzen.querySelectorAll('[data-dla]')) {
      const widac = pasuje(el.getAttribute('data-dla'), role);
      el.hidden = !widac;
      if (!widac) ukryte++;
    }
    return ukryte;
  }

  /* 18.12 (właściciel): „Co nowego” jest na samej górze Instrukcji i opisuje każdą aktualizację. Najnowsza rozwinięta,
     starsze zwinięte (klik rozwija) — strona nie rośnie z każdym wydaniem, a w PDF idą tytuły starszych. */
  function rysujHistorie(el, dane, role) {
    const h = historia(dane, role);
    const naglowek = w => `${esc(dataPL(w.data))}${w.tytul ? ' — ' + esc(w.tytul) : ''}`;
    const punkty = w => `<ul>${w.punkty.map(p => `<li>${esc(p.tekst)}</li>`).join('')}</ul>`;
    el.innerHTML = h.length
      ? h.map((w, i) => i === 0
        ? `<article class="gki-wpis" data-wpis="${esc(w.id)}"><h3>${naglowek(w)}</h3>${punkty(w)}</article>`
        : `<details class="gki-wpis" data-wpis="${esc(w.id)}"><summary><h3>${naglowek(w)}</h3></summary>${punkty(w)}</details>`).join('')
      : '<p class="gki-opis">Na razie nic nowego dla Twojej roli.</p>';
  }

  async function pobierzJson(adres) {
    const r = await global.fetch(adres, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function startStrony() {
    const d = global.document;
    const body = d.body;
    const aplikacja = body.getAttribute('data-instrukcja') || '';
    const { role, skad } = roleStrony(aplikacja);
    body.setAttribute('data-role', role ? role.join(' ') : '');
    filtruj(d, role);
    for (const el of d.querySelectorAll('[data-legenda-kolory]')) el.innerHTML = legendaKolorow();
    const dopisek = d.querySelector('[data-dopisek-rol]');
    if (dopisek) {
      dopisek.textContent = role
        ? 'Instrukcja pokazuje części dla Twojej roli. Czego tu nie ma, tego Twoja rola nie robi.'
        : 'Nie wiemy, kim jesteś na tym urządzeniu — pokazujemy całą instrukcję. Otwórz ją z menu aplikacji po zalogowaniu, żeby zobaczyć tylko swoją część.';
      dopisek.setAttribute('data-skad', skad);
    }
    for (const b of d.querySelectorAll('[data-pobierz-pdf]')) {
      b.addEventListener('click', () => {
        // Szczegóły (<details>) rozwinięte na wydruku — w PDF ma być wszystko, co osoba widzi.
        for (const x of d.querySelectorAll('details:not([open])')) { x.setAttribute('open', ''); x.setAttribute('data-otwarte-do-druku', ''); }
        global.print();
        for (const x of d.querySelectorAll('[data-otwarte-do-druku]')) { x.removeAttribute('open'); x.removeAttribute('data-otwarte-do-druku'); }
      });
    }
    // Zrzuty: tylko te, które są w zrzuty/zrzuty.json (lista od skryptu zrzutów).
    const figury = [...d.querySelectorAll('figure[data-zrzut]')];
    if (figury.length) {
      try {
        const lista = await pobierzJson('zrzuty/zrzuty.json');
        const jest = new Set(Array.isArray(lista && lista.zrzuty) ? lista.zrzuty : []);
        for (const f of figury) {
          const n = f.getAttribute('data-zrzut');
          if (!jest.has(n) || f.querySelector('img')) continue;
          const img = d.createElement('img');
          img.src = 'zrzuty/' + n + '.png';
          img.alt = f.getAttribute('data-opis') || (f.querySelector('figcaption') || {}).textContent || '';
          img.loading = 'lazy';
          img.addEventListener('error', () => f.classList.remove('gki-zrzut-jest'));
          f.prepend(img);
          f.classList.add('gki-zrzut-jest');
        }
      } catch (e) { /* brak listy zrzutów — same opisy */ }
    }
    for (const el of d.querySelectorAll('[data-co-nowego]')) {
      try { rysujHistorie(el, await pobierzJson(el.getAttribute('data-co-nowego')), role); } catch (e) {
        el.innerHTML = '<p class="gki-opis">Historia zmian wczyta się, gdy będzie połączenie.</p>';
      }
    }
    body.setAttribute('data-gotowe', '1');
  }

  /* --------------------------------------------------------------- 2. okno „Co nowego” w aplikacji */

  const stanOkna = { otwarte: null };

  function kluczPrzeczytanych(aplikacja, konto) { return 'hala.co-nowego.' + aplikacja + '.' + konto; }

  /* Okno nie wchodzi na inne okno (logowanie, „Nowe zasady WZ”, ustaw hasło) — czeka, aż zniknie (najwyżej 10 min). */
  function czekajNaWolnyEkran(d) {
    const zajety = () => [...d.querySelectorAll('[aria-modal="true"], dialog[open]')].some(x => x.id !== 'gkcn-tlo' && x.offsetParent !== null);
    return new Promise(gotowe => {
      if (!zajety()) { gotowe(true); return; }
      let n = 0;
      const t = global.setInterval(() => {
        if (!zajety() || ++n > 400) { global.clearInterval(t); gotowe(!zajety()); }
      }, 1500);
    });
  }

  function pokazOkno(co, opcje, poZamknieciu) {
    const d = global.document;
    if (!d || d.getElementById('gkcn-tlo')) return null;
    const tlo = d.createElement('div');
    tlo.id = 'gkcn-tlo';
    tlo.className = 'gkcn-tlo';
    tlo.setAttribute('role', 'dialog');
    tlo.setAttribute('aria-modal', 'true');
    tlo.setAttribute('aria-labelledby', 'gkcn-tytul');
    tlo.dataset.wpis = co.id;
    const instrukcja = opcje.instrukcja === false ? '' : (opcje.instrukcja || 'instrukcja.html');
    tlo.innerHTML = `<div class="gkcn-okno">
        <div class="gkcn-gora"><h2 class="gkcn-tytul" id="gkcn-tytul">Co nowego</h2>
          <p class="gkcn-podtytul">${esc(dataPL(co.data))}${co.tytul ? ' · ' + esc(co.tytul) : ''}</p></div>
        <ul class="gkcn-punkty">${co.punkty.map(p => `<li>${esc(p.tekst)}</li>`).join('')}</ul>
        ${instrukcja ? `<p class="gkcn-opis">Wszystkie zmiany i opis funkcji są w <a href="${esc(instrukcja)}#co-nowego" target="_blank" rel="noopener">Instrukcji</a>.</p>` : ''}
        <div class="gkcn-stopka"><button type="button" class="gkcn-rozumiem" data-rozumiem>${ikona('haczyk', 20)}Rozumiem</button></div>
      </div>`;
    d.body.appendChild(tlo);
    const b = tlo.querySelector('[data-rozumiem]');
    const zamknij = () => {
      d.removeEventListener('keydown', naKlawisz, true);
      tlo.remove();
      stanOkna.otwarte = null;
      poZamknieciu();
    };
    const naKlawisz = e => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); zamknij(); }   // Esc = „Rozumiem” (przeczytane)
    };
    d.addEventListener('keydown', naKlawisz, true);
    b.addEventListener('click', zamknij);
    // Fokus na „Rozumiem” (Enter zamyka), bez obwódki przy zwykłym otwarciu — obwódka tylko przy pracy klawiaturą.
    try { b.focus({ focusVisible: false }); } catch (e) { /* stara przeglądarka */ }
    stanOkna.otwarte = tlo;
    return tlo;
  }

  /* opcje: { aplikacja, konto, role, plik='co-nowego.json', instrukcja='instrukcja.html', dane (zamiast pobierania — testy),
             pokaz (zamiast okna — testy: pokaz(co, zamknij)) } → Promise<'pokazane'|'brak'|'przeczytane'|'nic-dla-roli'|'blad'> */
  async function start(opcje) {
    const o = Object.assign({ plik: 'co-nowego.json', instrukcja: 'instrukcja.html' }, opcje || {});
    if (!o.aplikacja) return 'blad';
    const role = normujRole(o.role);
    // Role dla strony instrukcji (ta sama przeglądarka) — tylko pokazywanie, serwer i tak pilnuje uprawnień.
    zapisz('hala.instrukcja.role.' + o.aplikacja, JSON.stringify({ role, kiedy: new Date().toISOString() }));
    if (o.konto == null || o.konto === '') return 'blad';
    let dane = o.dane;
    if (!dane) {
      try { dane = await pobierzJson(o.plik); } catch (e) { return 'blad'; }
    }
    const przeczytane = czytaj('hala.co-nowego.' + o.aplikacja + '.' + o.konto);
    const co = doOkna(dane, role, przeczytane);
    if (!co) return przeczytane ? 'przeczytane' : 'brak';
    const odhacz = () => zapisz('hala.co-nowego.' + o.aplikacja + '.' + o.konto, co.id);
    if (!co.punkty.length) { odhacz(); return 'nic-dla-roli'; }
    if (typeof o.pokaz === 'function') { o.pokaz(co, odhacz); return 'pokazane'; }
    const d = global.document;
    if (!d || stanOkna.otwarte) return 'brak';
    // Przeglądarka bez okna (testy aplikacji i skrypt zrzutów, DevTools) — okno zasłoniłoby ekran i łapało Esc; testy samego
    // okna włączają je jawnie: window.GK_CO_NOWEGO_W_TESTACH = true (Page.addScriptToEvaluateOnNewDocument).
    if (/HeadlessChrome/.test((global.navigator && global.navigator.userAgent) || '') && global.GK_CO_NOWEGO_W_TESTACH !== true) return 'bez-okna-w-testach';
    const wolny = await czekajNaWolnyEkran(d);
    if (!wolny || czytaj('hala.co-nowego.' + o.aplikacja + '.' + o.konto) === co.id) return 'brak';
    return pokazOkno(co, o, odhacz) ? 'pokazane' : 'brak';
  }

  /* Aplikacje hali (Panel, Produkcja, UR, KJ): wołane raz z HalaKonto.stopkaMenu. Startuje przy zalogowanej osobie
     i po każdym zalogowaniu (zmiana osoby na wspólnym telefonie). */
  function zHala(hala, opcje) {
    if (!hala || hala._gkCoNowego) return;
    hala._gkCoNowego = true;
    const o = Object.assign({ aplikacja: hala.aplikacja }, opcje || {});
    let ostatni = null;
    const sprobuj = () => {
      const p = hala.pracownik;
      const zalogowany = typeof hala.zalogowany === 'function' ? hala.zalogowany() : !!p;
      if (!p || !zalogowany || p.id == null) return;
      if (ostatni === String(p.id)) return;
      ostatni = String(p.id);
      start(Object.assign({}, o, { konto: p.id, role: p.role })).catch(() => {});
    };
    if (typeof hala.na === 'function') hala.na('sesja', s => { if (s && s.zalogowany === false) ostatni = null; else global.setTimeout(sprobuj, 0); });
    global.setTimeout(sprobuj, 2500);      // osoba z pamięci (start bez logowania) — po wczytaniu ekranu
  }

  global.GKInstrukcja = { pasuje, rozbijDla, normujRole, filtruj, historia, dataPL, legendaKolorow, KOLORY, start: startStrony };
  global.GKCoNowego = { start, zHala, doOkna, historia, kluczPrzeczytanych, NAJWIECEJ_PUNKTOW };

  if (global.document) {
    dolaczArkusz();
    const d = global.document;
    const ruszStrone = () => { if (d.body && d.body.hasAttribute('data-instrukcja')) startStrony().catch(() => {}); };
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', ruszStrone);
    else ruszStrone();
  }
})(typeof window !== 'undefined' ? window : this);
