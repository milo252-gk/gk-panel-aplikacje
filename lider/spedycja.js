/* Spedycja (właściciel 17.12.2026): Lider i Pracownicy Magazynu widzą trasy z Panelu Zarządczego SP — trasy dnia (Dziś, Jutro), co załadować przy każdej
   trasie (klient, miasto, towar, zamówienie, WZ) i tydzień do przodu. Tylko odczyt: zmienia Spedytor w Panelu SP, który wysyła migawkę do
   serwera (hala.py: spedycja_gk); tu czytamy ją przez hala.zapytaj (lider/serwer/rozszerzenie.py: GET /api/v1/lider/spedycja, role sprawdza serwer).

   Ekran działa tylko z siecią (jak RCP). Przerysowujemy go wyłącznie po nowych danych albo zmianie zakładki — nie przy każdym zdarzeniu hali —
   żeby rozwinięte trasy i przewinięcie zostały na miejscu. */

(function () {
  'use strict';

  const L = window.Lider, hala = L.hala, W = L.W, esc = L.esc;
  const ODSWIEZ_MS = 60000;
  // otwarte: klucz trasy → true/false, gdy osoba sama rozwinęła albo zwinęła trasę (inaczej domyślnie: Dziś i Jutro rozwinięte).
  const S = { odp: null, blad: '', ostatnio: 0, wczytuje: false, zakladka: 'dzis', otwarte: {} };
  let korzen = null;

  const tekstBledu = e => (e && e.kod === 403 ? 'Spedycję widzą Lider i Pracownicy Magazynu.'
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

  function punkt(p) {
    // Numery WZ z Panelu SP zwykle już zaczynają się od „WZ” — wtedy bez drugiego przedrostka.
    const wz = p.wz && (/^WZ\b/i.test(p.wz) ? p.wz : `WZ ${p.wz}`);
    const opis = [p.zamowienie && `Zamówienie ${p.zamowienie}`, wz].filter(Boolean).join(' · ');
    return `<li class="sped-punkt">
      <div class="sped-punkt-gora"><span class="sped-lp">${p.lp}.</span><b>${esc(p.klient)}</b>${p.miasto ? `<span class="slaby">${esc(p.miasto)}</span>` : ''}${znacznik(p.stan)}</div>
      ${p.towar ? `<p class="sped-towar">${esc(p.towar)}</p>` : ''}
      ${opis ? `<p class="slaby sped-dokumenty">${esc(opis)}</p>` : ''}
    </li>`;
  }

  function trasa(t, rozwiniete) {
    const otwarta = t.klucz in S.otwarte ? S.otwarte[t.klucz] : rozwiniete;
    const opis = [t.nazwa, t.wyjazd, t.ilePunktow].filter(Boolean).join(' · ');
    return `<details class="sped-trasa karta" data-trasa="${esc(t.klucz)}"${otwarta ? ' open' : ''}>
      <summary>
        <span class="sped-trasa-gora">${t.nr ? `<span class="znacznik nr">Nr ${esc(t.nr)}</span>` : ''}<b>${esc(t.kierowca)} · ${esc(t.auto)}</b>${znacznik(t.stan)}</span>
        <span class="slaby sped-trasa-opis">${esc(opis)}</span>
      </summary>
      <h3 class="sped-zaladuj">Co załadować</h3>
      ${t.punkty.length ? `<ol class="sped-punkty">${t.punkty.map(punkt).join('')}</ol>` : '<p class="slaby">Trasa nie ma jeszcze punktów.</p>'}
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
      el.innerHTML = '<div class="pusto"><p>Brak danych z Panelu Zarządczego SP. Trasy pojawią się tu, gdy Spedytor je zaplanuje (serwer dostaje je co kilka minut).</p></div>';
    } else {
      el.innerHTML = (v.nieaktualne ? '<p class="sped-uwaga" role="status">Dane z Panelu Zarządczego SP mogą być nieaktualne — sprawdź u Spedytora.</p>' : '')
        + (v.dni.length ? v.dni.map(d => `<section class="sped-dzien"><h2>${esc(d.naglowek)} <span class="slaby">(${d.trasy.length})</span></h2>
            ${d.trasy.map(t => trasa(t, v.rozwiniete)).join('')}</section>`).join('')
          : `<div class="pusto"><p>${esc(v.pusto)}</p></div>`);
    }
    korzen.querySelector('[data-stan]').textContent = v.stanZ;
  }

  function zbuduj(el) {
    // Magazyn ma Spedycję w dolnym pasku (W.spedycjaNaPasku) — bez linku „Więcej”; inni wchodzą z „Więcej” i do niego wracają.
    el.innerHTML = `${W.spedycjaNaPasku(L.hala.pracownik) ? '' : L.powrotDoWiecej()}<h1>Spedycja</h1>
      <p class="slaby">Trasy z Panelu Zarządczego SP — tylko podgląd. Zmiany wprowadza Spedytor.</p>
      <div class="hala-zlecenia-filtr sped-zakladki" role="group" aria-label="Które dni" data-zakladki></div>
      <p class="blad" role="alert" data-blad hidden></p>
      <div data-tresc><p class="slaby">Wczytuję…</p></div>
      <p class="slaby sped-stan" data-stan></p>`;
    korzen = el;
    el.addEventListener('click', ev => {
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
    if (korzen) korzen.textContent = '';
    korzen = null;
  });

  L.ekrany.spedycja = {
    rysuj(el) {
      if (!korzen || !el.contains(korzen)) {
        korzen = null; el.textContent = ''; ktoEkranu = (hala.pracownik || {}).id || null;
        zbuduj(el); rysujTresc(); wczytaj(); return;
      }
      if (Date.now() - S.ostatnio > ODSWIEZ_MS) wczytaj();
    },
  };
})();
