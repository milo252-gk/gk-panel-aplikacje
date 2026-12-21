/* Spedycja (właściciel 17.12.2026): Lider i Pracownicy Magazynu widzą trasy z Panelu Zarządczego SP — trasy dnia (Dziś, Jutro), co załadować przy każdej
   trasie (klient, miasto, towar, zamówienie, WZ) i tydzień do przodu. Tylko odczyt: zmienia Spedytor w Panelu SP, który wysyła migawkę do
   serwera (hala.py: spedycja_gk); tu czytamy ją przez hala.zapytaj (lider/serwer/rozszerzenie.py: GET /api/v1/lider/spedycja, role sprawdza serwer).

   Ekran działa tylko z siecią (jak RCP). Przerysowujemy go wyłącznie po nowych danych albo zmianie zakładki — nie przy każdym zdarzeniu hali —
   żeby rozwinięte trasy i przewinięcie zostały na miejscu.

   Właściciel 17.12 (po pierwszej wersji): punkty ponumerowane w kolejności rozładunku (1, 2, 3…, „ostatni”) ze zdaniem o załadunku od końca
   (W.trasaSpedycji) i zdjęcia WZ, które dołączył Spedytor (1.49.0): miniatury wczytują się dopiero, gdy są na ekranie (rozwinięta trasa),
   z tokenem w nagłówku (hala.zdjecieSpedycji → Blob → adres w pamięci karty); dotknięcie = powiększenie z przybliżaniem (Lider.powiekszenie). */

(function () {
  'use strict';

  const L = window.Lider, hala = L.hala, W = L.W, esc = L.esc;
  const ODSWIEZ_MS = 60000;
  // otwarte: klucz trasy → true/false, gdy osoba sama rozwinęła albo zwinęła trasę (inaczej domyślnie: Dziś i Jutro rozwinięte).
  const S = { odp: null, blad: '', ostatnio: 0, wczytuje: false, zakladka: 'dzis', otwarte: {} };
  let korzen = null;
  // Zdjęcia WZ: id → { adres } (wczytane) | { blad } | { czeka: Promise }. Zdjęcie o danym id się nie zmienia (nowe zdjęcie = nowe id),
  // więc trzymamy je do zmiany osoby; przy wylogowaniu adresy zwalniamy.
  let obrazy = new Map();
  let obserwator = null;
  const BRAK_SIECI = 'Bez sieci — zdjęcia WZ teraz nie widać';
  const W_DRODZE = 'Zdjęcie WZ jeszcze nie dotarło z GK Strefa Płyt';

  const tekstBledu = e => (e && e.kod === 403 ? 'Spedycję widzą Lider Magazynu i Pracownicy Magazynu.'
    : (e && e.message) || 'Brak połączenia z serwerem — Spedycja działa tylko z siecią.');

  async function wczytaj() {
    if (S.wczytuje) return;
    S.wczytuje = true;
    const kto = (hala.pracownik || {}).id;          // odpowiedź dla osoby, która w międzyczasie się wylogowała, nie trafia do następnej
    try {
      const odp = await hala.zapytaj('GET', '/api/v1/lider/spedycja');
      if (kto === (hala.pracownik || {}).id) { S.odp = odp; S.blad = ''; }
    } catch (e) {
      if (kto === (hala.pracownik || {}).id) S.blad = tekstBledu(e);
    } finally {
      S.wczytuje = false;
      S.ostatnio = Date.now();
      rysujTresc();
    }
  }

  const znacznik = z => (z ? `<span class="znacznik ${esc(z.klasa)}">${esc(z.tekst)}</span>` : '');

  const miniatura = z => (z.plik ? plikWz(z) : `<button type="button" class="sped-miniatura" data-zdjecie="${esc(z.id)}" data-jest="${z.jest ? 1 : 0}"
      aria-label="${esc(z.podpis)} — powiększ" title="${esc(z.podpis)}"><img alt="${esc(z.podpis)}" hidden><span class="slaby" data-napis></span></button>`);
  /* 1.52.0 (właściciel 18.12): plik WZ (PDF, skan, arkusz) — ikona dokumentu, numer i nazwa pliku; dotknięcie pobiera plik (token w nagłówku,
     jak zdjęcie) i otwiera go w nowej karcie (PDF) albo zapisuje pod jego nazwą (inne pliki). */
  const plikWz = z => `<button type="button" class="sped-plik" data-plik-wz="${esc(z.id)}" data-jest="${z.jest ? 1 : 0}" data-nazwa="${esc(z.nazwa || 'Plik WZ')}" data-pdf="${z.pdf ? 1 : 0}"
      title="${esc(z.podpis)} — otwórz plik"${z.jest ? '' : ' disabled'}>${L.ik('dokument', 20)}<span><b>${esc(z.podpis)}</b><span class="slaby" data-napis>${
      esc(z.jest ? (z.nazwa || 'Plik WZ') : W_DRODZE)}</span></span></button>`;

  function punkt(p) {
    // Numery WZ z Panelu SP zwykle już zaczynają się od „WZ” — wtedy bez drugiego przedrostka.
    const wz = p.wz && (/^WZ\b/i.test(p.wz) ? p.wz : `WZ ${p.wz}`);
    const opis = [p.zamowienie && `Zamówienie ${p.zamowienie}`, wz].filter(Boolean).join(' · ');
    return `<li class="sped-punkt">
      <div class="sped-punkt-gora"><span class="znacznik nr sped-lp" aria-label="Punkt ${p.lp}${p.ostatni ? ', ostatni' : ''}">${p.lp}</span>${
        p.ostatni ? '<span class="znacznik neutral">ostatni</span>' : ''}<b>${esc(p.klient)}</b>${p.miasto ? `<span class="slaby">${esc(p.miasto)}</span>` : ''}${znacznik(p.stan)}</div>
      ${p.towar ? `<p class="sped-towar">${esc(p.towar)}</p>` : ''}
      ${opis || p.bezNumeru ? `<p class="slaby sped-dokumenty">${esc(opis)}${p.bezNumeru
        ? `${opis ? ' ' : ''}<span class="znacznik neutral">${esc(W.NAPIS_WZ_BEZ_NUMERU)}</span>` : ''}</p>` : ''}
      ${p.zdjecia.length ? `<div class="sped-wz" role="group" aria-label="WZ (zdjęcia i pliki)">${p.zdjecia.map(miniatura).join('')}</div>` : ''}
    </li>`;
  }

  function trasa(t, rozwiniete) {
    const otwarta = t.klucz in S.otwarte ? S.otwarte[t.klucz] : rozwiniete;
    const opis = [t.nazwa, t.wyjazd, t.ilePunktow].filter(Boolean).join(' · ');
    return `<details class="sped-trasa karta" data-trasa="${esc(t.klucz)}"${otwarta ? ' open' : ''}>
      <summary>
        <span class="sped-trasa-gora">${t.nr ? `<span class="znacznik nr">Nr ${esc(t.nr)}</span>` : ''}<b>${esc(t.kierowca)} · ${esc(t.auto)}</b>${znacznik(t.stan)}${
          t.zaladowane ? znacznik({ tekst: t.zaladowane, klasa: 'ok' }) : ''}</span>
        <span class="slaby sped-trasa-opis">${esc(opis)}</span>
      </summary>
      <h3 class="sped-zaladuj">Co załadować — kolejność rozładunku</h3>
      ${t.punkty.length ? `<ol class="sped-punkty">${t.punkty.map(punkt).join('')}</ol>`
        : `<p class="slaby">Trasa nie ma jeszcze punktów${t.czekaZaladunek ? ' — zadanie „Załaduj auto” jeszcze nie powstało' : ''}.</p>`}
      ${t.zaladunek ? `<p class="sped-zaladunek">${esc(t.zaladunek)}</p>` : ''}
      ${t.czekaZaladunek && t.punkty.length ? `<p class="slaby sped-czeka-zaladunek">${esc(t.czekaZaladunek)}</p>` : ''}
    </details>`;
  }

  function rysujTresc() {
    if (!korzen) return;
    const el = korzen.querySelector('[data-tresc]');
    const v = W.spedycja(S.odp, Date.now(), S.zakladka);
    S.zakladka = v.zakladka;
    const bladEl = korzen.querySelector('[data-blad]');
    bladEl.textContent = S.blad;
    bladEl.hidden = !S.blad;
    korzen.querySelector('[data-zakladki]').innerHTML = v.zakladki.map(z =>
      `<button type="button" data-zakladka="${z.kod}" aria-pressed="${z.kod === v.zakladka}">${esc(z.tekst)}<span class="hala-filtr-ile">${z.ile}</span></button>`).join('');
    if (!S.odp) {
      el.innerHTML = S.blad ? '' : '<p class="slaby">Wczytuję…</p>';
    } else if (v.brak) {
      el.innerHTML = '<div class="pusto"><p>Brak danych z GK Strefa Płyt. Trasy pojawią się tu, gdy Spedytor je zaplanuje (serwer dostaje je co kilka minut).</p></div>';
    } else {
      el.innerHTML = (v.nieaktualne ? '<p class="sped-uwaga" role="status">Dane z GK Strefa Płyt mogą być nieaktualne — sprawdź u Spedytora.</p>' : '')
        + (v.dni.length ? v.dni.map(d => `<section class="sped-dzien"><h2>${esc(d.naglowek)} <span class="slaby">(${d.trasy.length})</span></h2>
            ${d.trasy.map(t => trasa(t, v.rozwiniete)).join('')}</section>`).join('')
          : `<div class="pusto"><p>${esc(v.pusto)}</p></div>`);
    }
    korzen.querySelector('[data-stan]').textContent = v.stanZ;
    pilnujMiniatur();
    pokazCel();
  }

  // ------------------------------------------------------------ zdjęcia WZ (1.49.0)
  function pokazMiniature(b) {
    const z = obrazy.get(b.dataset.zdjecie), img = b.querySelector('img'), napis = b.querySelector('[data-napis]');
    if (z && z.adres) { img.src = z.adres; img.hidden = false; napis.textContent = ''; b.disabled = false; return; }
    img.hidden = true;
    napis.textContent = b.dataset.jest !== '1' ? W_DRODZE : z && z.blad ? z.blad : 'Wczytuję…';
    b.disabled = !(z && z.adres);
  }

  async function wczytajZdjecie(id) {
    const byl = obrazy.get(id);
    if (byl && (byl.adres || byl.czeka)) return;
    const kto = (hala.pracownik || {}).id;
    const czeka = hala.zdjecieSpedycji(id).then(blob => {
      if (kto !== (hala.pracownik || {}).id) return;            // osoba się zmieniła — nie zostawiamy zdjęcia następnej
      obrazy.set(id, { adres: URL.createObjectURL(blob) });
    }).catch(e => {
      obrazy.set(id, { blad: e && e.kod === 404 ? W_DRODZE : e && e.kod === 403 ? 'Zdjęcia WZ widzą Lider Magazynu i Pracownicy Magazynu.' : BRAK_SIECI });
    }).then(() => {
      if (korzen) korzen.querySelectorAll(`[data-zdjecie="${CSS.escape(id)}"]`).forEach(pokazMiniature);
    });
    obrazy.set(id, { czeka });
  }

  /* Leniwe wczytywanie: tylko miniatury na ekranie (zwinięta trasa ich nie pokazuje). Bez IntersectionObserver — od razu. Po błędzie sieci
     następne przerysowanie (odświeżenie co minutę) próbuje jeszcze raz. */
  function pilnujMiniatur() {
    if (!korzen) return;
    if (obserwator) obserwator.disconnect();
    const miniatury = Array.from(korzen.querySelectorAll('[data-zdjecie]'));
    for (const [id, z] of obrazy) if (z.blad && z.blad === BRAK_SIECI) obrazy.delete(id);
    miniatury.forEach(pokazMiniature);
    const doWczytania = miniatury.filter(b => b.dataset.jest === '1');
    if (typeof IntersectionObserver !== 'function') { doWczytania.forEach(b => wczytajZdjecie(b.dataset.zdjecie)); return; }
    obserwator = new IntersectionObserver(wpisy => wpisy.forEach(w => {
      if (w.isIntersecting) { obserwator.unobserve(w.target); wczytajZdjecie(w.target.dataset.zdjecie); }
    }), { rootMargin: '200px 0px' });
    doWczytania.forEach(b => obserwator.observe(b));
  }

  async function otworzPlik(b) {
    const id = b.dataset.plikWz, nazwa = b.dataset.nazwa || 'Plik WZ', napis = b.querySelector('[data-napis]');
    // Nowa karta od razu (w geście dotknięcia) — po pobraniu przeglądarka zablokowałaby otwarcie jako wyskakujące okno.
    const karta = b.dataset.pdf === '1' ? window.open('', '_blank') : null;
    b.disabled = true;
    if (napis) napis.textContent = 'Wczytuję…';
    try {
      const z = obrazy.get(id);
      let adres = z && z.adres;
      if (!adres) { adres = URL.createObjectURL(await hala.zdjecieSpedycji(id)); obrazy.set(id, { adres }); }
      if (karta) karta.location.href = adres;
      else { const a = document.createElement('a'); a.href = adres; a.download = nazwa; document.body.appendChild(a); a.click(); a.remove(); }
      if (napis) napis.textContent = nazwa;
    } catch (e) {
      if (karta) karta.close();
      if (napis) napis.textContent = e && e.kod === 404 ? W_DRODZE : e && e.kod === 403 ? 'Pliki WZ widzą Lider Magazynu i Pracownicy Magazynu.' : BRAK_SIECI;
    } finally { b.disabled = false; }
  }

  function powiekszZdjecie(b) {
    const grupa = Array.from(b.closest('.sped-wz').querySelectorAll('[data-zdjecie]'));
    const lista = [];
    let nr = 0;
    grupa.forEach(x => {
      const z = obrazy.get(x.dataset.zdjecie);
      if (!z || !z.adres) return;
      if (x === b) nr = lista.length;
      lista.push({ adres: z.adres, podpis: x.getAttribute('title') || 'Zdjęcie WZ' });
    });
    if (lista.length) L.powiekszenie(lista, nr, b, { przyblizanie: true });
  }

  function zwolnijObrazy() {
    if (obserwator) obserwator.disconnect();
    obserwator = null;
    for (const z of obrazy.values()) if (z.adres) URL.revokeObjectURL(z.adres);
    obrazy = new Map();
  }

  function zbuduj(el) {
    // Magazyn ma Spedycję w dolnym pasku (W.spedycjaNaPasku) — bez linku „Więcej”; inni wchodzą z „Więcej” i do niego wracają.
    el.innerHTML = `${W.spedycjaNaPasku(L.hala.pracownik) ? '' : L.powrotDoWiecej()}<h1>Spedycja</h1>
      <p class="slaby">Trasy z GK Strefa Płyt — tylko podgląd. Zmiany wprowadza Spedytor.</p>
      <div class="hala-zlecenia-filtr sped-zakladki" role="group" aria-label="Które dni" data-zakladki></div>
      <p class="blad" role="alert" data-blad hidden></p>
      <div data-tresc><p class="slaby">Wczytuję…</p></div>
      <p class="slaby sped-stan" data-stan></p>`;
    korzen = el;
    el.addEventListener('click', ev => {
      const m = ev.target.closest('[data-zdjecie]');
      if (m) { powiekszZdjecie(m); return; }
      const f = ev.target.closest('[data-plik-wz]');
      if (f) { otworzPlik(f); return; }
      const b = ev.target.closest('[data-zakladka]');
      if (!b) return;
      S.zakladka = b.dataset.zakladka;
      rysujTresc();
    });
    // „toggle” nie bąbelkuje — słuchamy w fazie przechwytywania; pamiętamy wybór osoby do końca sesji tej karty.
    el.addEventListener('toggle', ev => {
      const d = ev.target.closest && ev.target.closest('details[data-trasa]');
      if (d) S.otwarte[d.dataset.trasa] = d.open;
    }, true);
  }

  // Wspólny telefon: dane i rozwinięcia poprzedniej osoby nie przechodzą na następną.
  let ktoEkranu = null;
  hala.na('sesja', () => {
    const kto = (hala.pracownik || {}).id || null;
    if (kto === ktoEkranu) return;
    ktoEkranu = kto;
    S.odp = null; S.blad = ''; S.ostatnio = 0; S.zakladka = 'dzis'; S.otwarte = {};
    zwolnijObrazy();
    if (korzen) korzen.textContent = '';
    korzen = null;
  });

  /* 17.12 (Załaduj auto): przycisk „Otwórz Spedycję” na karcie zadania, w oknie „Auto czeka na załadunek” i dotknięte powiadomienie
     otwierają ekran na zakładce dnia trasy z rozwiniętą tą trasą (Nr …) i przewijają do niej. Gdy danych jeszcze nie ma — po wczytaniu. */
  function pokazCel() {
    if (!S.cel || !korzen || !S.odp) return;
    const d = Array.from(korzen.querySelectorAll('details[data-trasa]')).find(x => x.dataset.trasa === S.cel);
    S.cel = null;
    if (!d) return;
    d.open = true;
    if (d.scrollIntoView) d.scrollIntoView({ block: 'start' });
  }
  L.otworzSpedycje = cel => {
    if (cel && cel.nr) {
      const klucz = `${cel.data || ''}/${cel.nr}`;
      S.zakladka = W.zakladkaSpedycji(cel.data, Date.now());
      S.otwarte[klucz] = true;
      S.cel = klucz;
    }
    if (L.stan.ekran === 'spedycja' && korzen) { rysujTresc(); pokazCel(); return; }
    L.pokazEkran('spedycja');
  };

  L.ekrany.spedycja = {
    rysuj(el) {
      if (!korzen || !el.contains(korzen)) {
        korzen = null; el.textContent = ''; ktoEkranu = (hala.pracownik || {}).id || null;
        zbuduj(el); rysujTresc(); pokazCel(); wczytaj(); return;
      }
      if (S.cel) { rysujTresc(); pokazCel(); }
      if (Date.now() - S.ostatnio > ODSWIEZ_MS) wczytaj();
    },
  };
})();
