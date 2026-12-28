/* Most między ekranem „Portfel i finanse” (ramka) a serwerem. Ekran trzyma dane w zmiennej DB; most wczytuje je z serwera, a po zmianie
   wysyła tylko zmienione rekordy razem z ich numerem wersji — dwie osoby naraz nie nadpiszą sobie danych po cichu. */
const MOST = (() => {
  const API = window.parent !== window && window.parent.GKPortfelApi;
  const TABLICE = ['cl', 'acts', 'trips', 'pr', 'req'];
  let stan = null, rev = {}, zdjecie = new Map(), H = null, praca = false, czeka = null, meSzefa = '', ostatni = 0;
  let ponow = 0, doNalozenia = null;                       // zmiany z ekranu do przeniesienia na świeżo pobrany stan
  let ponawiana = null;                                    // paczka bez odpowiedzi serwera: najpierw idzie jeszcze raz ta sama, potem dalsze zmiany
  /* Kolory z motywu programu: przepisujemy tokeny ze strony, na której stoi ramka — także po przełączeniu jasny/ciemny. */
  const TOKENY = ['tlo', 'karta', 'tekst', 'tekst-slaby', 'ramka', 'ramka-mocna', 'tlo-neutralne', 'info-tlo', 'pole-tlo', 'akcent-tekst', 'granat', 'na-marce',
    'na-barwie', 'niebieski', 'zielony', 'zielony-tlo', 'czerwony', 'czerwony-tlo', 'zolty', 'zolty-tlo', 'nasze-tlo', 'nasze-tekst', 'pomarancz',
    'toast-tlo', 'toast-tekst', 'zaslona', 'glowny-tlo', 'glowny-tekst', 'wybrany-tlo', 'wybrany-tekst'];
  function motyw() {
    const z = window.parent.document.documentElement, s = window.parent.getComputedStyle(z), ja = document.documentElement;
    TOKENY.forEach(t => { const w = s.getPropertyValue('--' + t).trim(); if (w) ja.style.setProperty('--' + t, w); else ja.style.removeProperty('--' + t); });
    ja.style.colorScheme = s.colorScheme;
  }
  if (API) {
    motyw();
    new MutationObserver(motyw).observe(window.parent.document.documentElement, { attributes: true });
  }
  let wLocie = null;                                       // paczki wysłane, a jeszcze niepotwierdzone (klucz -> treść)

  function plasko(DB) {
    const m = new Map();
    TABLICE.forEach(k => (DB[k] || []).forEach(x => m.set(k + '|' + x.id, JSON.stringify(x))));
    Object.keys(DB.set).forEach(k => { if (k !== 'me' && DB.set[k] !== undefined) m.set('set|' + k, JSON.stringify(DB.set[k])); });
    Object.keys(DB.segHist || {}).forEach(k => m.set('segHist|' + k, JSON.stringify(DB.segHist[k])));
    if (DB.li) m.set('li|li', JSON.stringify(DB.li));
    return m;
  }
  const klucz = s => { const i = s.indexOf('|'); return [s.slice(0, i), s.slice(i + 1)]; };
  const numer = (k, id) => (rev[k] || {})[id] || 0;

  async function pobierz(zostaw) {
    const s = await API.get('/api/portfel/stan');
    ostatni = Date.now();
    if (zostaw && zostaw(s)) return false;
    stan = s;
    rev = stan.rev;
    return true;
  }
  function migawka(DB) {
    zdjecie = plasko(DB);
    // Ustawienia domyślne, których serwer jeszcze nie ma, zapisze pierwszy zapis Szefa.
    [...zdjecie.keys()].forEach(s => { const [k, id] = klucz(s); if (k === 'set' && !(id in (stan.dane.set || {}))) zdjecie.delete(s); });
    if (doNalozenia) { const n = doNalozenia; doNalozenia = null; naloz(DB, n); }
  }
  /* Niewysłane zmiany osoby na nowym stanie z serwera: tylko pola, które sama zmieniła. Rekord, który ktoś w tym czasie zapisał albo
     usunął, zostaje w wersji z serwera — nigdy nie wysyłamy starego obrazu całego ekranu. */
  function naloz(DB, zmiany) {
    let pominiete = 0;
    const obiekt = x => x && typeof x === 'object' && !Array.isArray(x);
    zmiany.forEach(({ s, d, baza, nr }) => {
      const [k, id] = klucz(s);
      if (numer(k, id) !== nr) { pominiete += 1; return; }
      const nowe = zdjecie.get(s) === undefined ? undefined : JSON.parse(zdjecie.get(s));
      let w = d;
      if (obiekt(d) && obiekt(nowe) && obiekt(baza)) {
        w = Object.assign({}, nowe);
        new Set(Object.keys(d).concat(Object.keys(baza))).forEach(p => {
          if (JSON.stringify(d[p]) === JSON.stringify(baza[p])) return;
          if (d[p] === undefined) delete w[p]; else w[p] = d[p];
        });
      }
      if (k === 'li') DB.li = w || '';
      else if (!TABLICE.includes(k)) { if (w === null) delete DB[k][id]; else DB[k][id] = w; }
      else {
        const i = DB[k].findIndex(x => String(x.id) === id);
        if (w === null) { if (i >= 0) DB[k].splice(i, 1); } else if (i >= 0) DB[k][i] = w; else DB[k].push(w);
      }
    });
    if (pominiete) blad('Część ostatnich zmian nie weszła, bo ktoś zapisał to samo wcześniej – sprawdź i popraw.');
  }
  function blad(tekst) { if (H) H.toast(tekst); }

  /* Różnica między stanem na ekranie a tym, co ma serwer. `wLocie` = już wysłane — liczy się jako zapisane, z numerem o 1 większym. */
  function roznica(teraz, klienci) {
    const baza = s => (wLocie && wLocie.has(s) ? wLocie.get(s) : zdjecie.get(s));
    const nr = (s, k, id) => (wLocie && wLocie.has(s) ? (wLocie.get(s) === undefined ? 0 : numer(k, id) + 1) : numer(k, id));
    const zmiany = [];
    teraz.forEach((v, s) => {
      const stare = baza(s);
      if (v === stare) return;
      const [k, id] = klucz(s);
      if (!stan.ja.szef && (k === 'set' || k === 'li' || k === 'segHist')) return;
      const z = { k, id, d: JSON.parse(v), rev: nr(s, k, id) };
      if ((k === 'cl' || k === 'acts') && stare) z.p = JSON.parse(stare);
      zmiany.push([s, v, z]);
    });
    const klucze = new Set(zdjecie.keys());
    if (wLocie) wLocie.forEach((v, s) => klucze.add(s));
    klucze.forEach(s => {
      const stare = baza(s);
      if (stare === undefined || teraz.has(s)) return;
      const [k, id] = klucz(s);
      if (!stan.ja.szef && ['set', 'li', 'segHist'].includes(k)) return;
      const z = { k, id, d: null, rev: nr(s, k, id) };
      // Działanie znika razem z klientem usuniętym z portfela: w programie zadanie i wizyta zostają.
      if (k === 'acts') { z.p = JSON.parse(stare); z.bez = !klienci.has(z.p.cid); }
      zmiany.push([s, undefined, z]);
    });
    return zmiany.sort((a, b) => (a[2].k === 'cl' ? 0 : 1) - (b[2].k === 'cl' ? 0 : 1));
  }
  const idKlientow = DB => new Set((DB.cl || []).concat(DB.pr || []).map(x => x.id));

  async function wyslij(DB) {
    const teraz = plasko(DB);
    if (stan.ja.odczyt) { if (rozne(DB)) { blad('To konto tylko ogląda – zmiana nie została zapisana.'); await odNowa(null); } return; }
    const powtorka = ponawiana, zmiany = powtorka || roznica(teraz, idKlientow(DB));
    if (!zmiany.length) return;
    wLocie = new Map(zmiany.map(([s, v]) => [s, v]));
    let w;
    try { w = await API.wyslij(JSON.stringify(zmiany.map(x => x[2]))); } catch (e) { wLocie = null; throw e; }
    const ok = new Map(w.zapisane.map(x => [x.k + '|' + x.id, x.rev]));
    const odmowy = w.odrzucone;
    zmiany.forEach(([s, v]) => {
      if (!ok.has(s)) return;
      const [k, id] = klucz(s);
      if (v === undefined) { zdjecie.delete(s); if (rev[k]) delete rev[k][id]; } else { zdjecie.set(s, v); (rev[k] = rev[k] || {})[id] = ok.get(s); }
    });
    wLocie = null;
    const reszta = zmiany.filter(([s]) => !ok.has(s) && !odmowy.some(o => o.k + '|' + o.id === s));
    ponawiana = w.blad && !w.odmowa && reszta.length ? reszta : null;
    if (w.blad) throw new Error(w.blad);
    if (powtorka) czeka = true;                            // to, co dopisano po zerwaniu połączenia, idzie następną paczką
    if (odmowy.length) {
      const z = odmowy.filter(o => o.powod);
      if (z.length) blad(z[0].powod + (z.length > 1 ? ` (i ${z.length - 1} innych)` : ''));
      await odNowa(new Map(zmiany.filter(([s]) => !ok.has(s)).map(([s, v]) => [s, v])));
    }
  }
  // Zmiana zrobiona przez człowieka — bez ustawień domyślnych i historii segmentów, które ekran dolicza sama przy oglądaniu.
  function rozne(DB) {
    return roznica(plasko(DB), idKlientow(DB)).some(([s, , z]) => (z.k === 'set' ? zdjecie.has(s) : z.k !== 'segHist' && z.k !== 'li'));
  }
  /* Wczytuje stan od nowa. `odrzucone` (klucz -> odrzucona treść): tych zmian już nie ponawiamy; wszystko, co osoba zmieniła w czasie
     zapisu i pobierania, przenosimy na nowy stan. null = konto tylko ogląda, niczego nie przenosimy. */
  async function odNowa(odrzucone) {
    const s = await API.get('/api/portfel/stan');
    ostatni = Date.now();
    const reszta = odrzucone && roznica(plasko(H.db()), idKlientow(H.db())).filter(([k]) => !odrzucone.has(k))
      .map(([k, , z]) => ({ s: k, d: z.d, baza: zdjecie.has(k) ? JSON.parse(zdjecie.get(k)) : undefined, nr: z.rev }));
    stan = s;
    rev = stan.rev;
    doNalozenia = reszta && reszta.length ? reszta : null;
    if (doNalozenia) czeka = true;
    H.odswiez();
  }

  async function zapisz(DB) {
    if (stan.ja.szef) meSzefa = DB.set.me || '';
    if (praca) { czeka = true; return; }
    praca = true;
    document.body.classList.add('zapisuje');
    try { await wyslij(DB); } catch (e) {
      blad('Nie zapisano: ' + ((e && e.message) || 'brak połączenia z serwerem') + ' – spróbuję ponownie.');
      clearTimeout(ponow); ponow = setTimeout(() => zapisz(H.db()), 6000);
    }
    praca = false;
    document.body.classList.remove('zapisuje');
    if (czeka) { czeka = null; zapisz(H.db()); }           // zawsze to, co jest TERAZ na ekranie — stary obraz kasowałby cudze zmiany
  }

  // Zmiany innych osób i zmiany zrobione w programie: po powrocie na kartę, gdy nic nie jest pisane ani otwarte.
  async function sprawdz(wymus) {
    if (!stan || praca || czeka || ponawiana || (!wymus && Date.now() - ostatni < 45000)) return;
    const a = document.activeElement, pisze = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (pisze || document.getElementById('modal').innerHTML) return;
    try {
      // Coś zmieniono albo otwarto w czasie pobierania: zostaje stan z ekranu, nowszy przyjdzie następnym razem.
      const zmienione = () => praca || czeka || ponawiana || document.getElementById('modal').innerHTML || rozne(H.db());
      if (zmienione()) return;
      if (await pobierz(s => zmienione() || JSON.stringify(s.dane) === JSON.stringify(stan.dane))) H.odswiez();
    } catch (e) { /* chwilowy brak połączenia — następne sprawdzenie */ }
  }

  return {
    dane: () => JSON.parse(JSON.stringify(Object.assign({}, stan.dane,
      Object.fromEntries(TABLICE.map(k => [k, Object.values(stan.dane[k] || {})])), { li: (stan.dane.li || {}).li || '' }))),
    migawka, zapisz,
    szef: () => stan.ja.szef,
    odczyt: () => stan.ja.odczyt,                          // Prezes: pola do wpisywania wyłączone, zostają filtry
    // Handlowiec i przedstawiciel: „Mój dzień” jest tylko w Sprzedaży. Szef planuje stąd zespołowi, Prezes ogląda — u nich zostaje.
    bezDnia: () => !stan.ja.szef && !stan.ja.odczyt,
    mediana: () => stan.mediana,
    maKonto: imie => stan.konta.includes(imie),
    ustawRole(DB) {
      const s = DB.set, uzyte = new Set(DB.cl.map(c => c.op).concat(DB.pr ? DB.pr.map(p => p.op) : []));
      s.users = [...new Set((s.users || []).filter(u => !/^Handlowiec \d+$/.test(u) || uzyte.has(u)).concat(stan.sprzedawcy, [...uzyte].filter(Boolean)))];
      if (stan.ja.szef) s.me = s.users.includes(meSzefa) ? meSzefa : '';
      else if (stan.ja.odczyt) s.me = '';
      else { s.me = stan.ja.imie; if (!s.users.includes(s.me)) s.users.push(s.me); }
      if (!s.users.length) s.users.push(stan.ja.imie);
      DB.cl.forEach(c => { delete c.sample; });
    },
    async geo(q) {
      const w = await API.get('/api/portfel/geo?q=' + encodeURIComponent(q));
      return w && w.lat != null ? { lat: w.lat, lng: w.lng, name: q } : null;
    },
    async start(h) {
      H = h;
      if (!API) { location.replace('./'); return; }
      try { await pobierz(); } catch (e) {
        document.getElementById('view').innerHTML = '<div class="empty"></div>';
        document.querySelector('#view .empty').textContent = 'Nie udało się wczytać danych: ' + ((e && e.message) || 'brak połączenia');
        return;
      }
      document.getElementById('me').disabled = !stan.ja.szef;
      document.body.classList.toggle('nie-szef', !stan.ja.szef);
      document.body.classList.toggle('tylko-odczyt', stan.ja.odczyt);
      h.rysuj();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sprawdz(); });
      setInterval(() => sprawdz(), 60000);
      // Przejście na inny ekran programu usuwa ramkę: niewysłane zmiany oddajemy programowi, który dośle je bez niej.
      addEventListener('pagehide', () => {
        if (!stan || stan.ja.odczyt) return;
        if (ponawiana && !wLocie) {
          API.wyslij(JSON.stringify(ponawiana.map(x => x[2]))).catch(() => { });
          wLocie = new Map(ponawiana.map(([s, v]) => [s, v]));
        }
        const z = roznica(plasko(H.db()), idKlientow(H.db())).map(x => x[2]);
        if (z.length) API.wyslij(JSON.stringify(z)).catch(() => { });
      });
    },
    sprawdz,
    kopia: () => API.post('/api/portfel/kopia', {}),
    dosprzedaz: () => API.dosprzedaz(),
  };
})();
