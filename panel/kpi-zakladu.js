/* GK Produkcja — Panel → KPI → Zakład: wskaźniki kierownictwa z huba (GET /api/v1/panel/kpi-zakladu, panel/serwer/kpi_zakladu.py).
   Właściciel 19.12: KPI zastępuje Statystyki; Kierownik zakładu, Menedżer i Prezes widzą w jednym miejscu także plan przeglądów
   i typy usterek (dawne Statystyki UR), dyscyplinę zmian, jakość KJ (partie, alerty, braki), magazyn i spedycję oraz RCP.
   Liczy serwer (te same reguły co poranne podsumowanie, Raporty i eksport) — tu tylko pamięć na 5 min i HTML (tokeny, gk-kafelki).
   API:
     PanelKpiZakladu.dni(okno, dzienZakladu) → { od, do } — dni zakładu okresu (koniec okna wyłącznie)
     PanelKpiZakladu.dopisekDni(okno, dni, zLokalnego) → '' | „cały dzień 19.12” | „całe dni 19.12–20.12” (okres krótszy niż pełne dni)
     PanelKpiZakladu.wczytaj(hala, od, do, ponow) → null (liczy się) | { dane } | { blad } | { brakTrasy }
     PanelKpiZakladu.czesci(dane) → [{ kod, tytul, html }] — części do KPI → Zakład (czysta funkcja) */
(function (global) {
  'use strict';
  const TTL_MS = 5 * 60 * 1000;
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const proc = (a, b) => (b ? Math.round(a * 100 / b) : null);
  const zProc = v => (v === null || v === undefined ? '—' : `${v} %`);
  function godziny(min) {
    const m = Math.round(Number(min) || 0);
    if (m < 60) return `${m} min`;
    return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  }

  /* Właściciel 19.12: każdy kafel ma „i” z definicją (HalaMiary, wspolne/klient/miary.js — klucz `info`), jak kafle Zakład i Awarie. */
  function kafel(etykieta, wartosc, podpis, klasa, info) {
    const M = global.HalaMiary, tytul = M && info ? M.title(info) : '';
    return `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}"${tytul ? ` title="${esc(tytul)}"` : ''}><span class="etykieta">${esc(etykieta)}</span><b>${esc(wartosc)}</b>${podpis ? `<small>${esc(podpis)}</small>` : ''}${M && info ? M.przycisk(info) : ''}</div>`;
  }
  const kafelki = lista => `<div class="gk-kafelki hala-kafelki">${lista.join('')}</div>`;
  const stanProc = (v, dobry) => (v === null ? 'zero' : v >= (dobry || 80) ? 'dobrze' : 'pilne');
  const ileKlasa = (n, klasa) => (n ? klasa || '' : 'zero');
  function tabela(naglowki, wiersze, klasa) {
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow ${klasa || ''}">
      <thead><tr>${naglowki.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead>
      <tbody>${wiersze.map(w => `<tr><td class="osoba">${esc(w[0])}</td>${w.slice(1).map((v, i) => `<td data-et="${esc(naglowki[i + 1])}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  /* Dni zakładu okna {od, do} (ms; do wyłącznie) — endpoint liczy całe dni. */
  function dni(okno, dzienZakladu) {
    return { od: dzienZakladu(okno.od), do: dzienZakladu(Math.max(okno.od, okno.do - 1)) };
  }

  /* Test nocny 19.12: okres krótszy niż pełne dni (np. „Ta zmiana” III 22:00–6:00) — serwer liczy CAŁE dni zakładu, więc karta mówi to
     wprost: „cały dzień 19.12” / „całe dni 19.12–20.12”. Okno z pełnych dni — '' (bez dopisku). zLokalnego = Hala.zLokalnego. */
  function dopisekDni(okno, dniOkresu, zLokalnego) {
    const czesci = t => String(t).split('-').map(Number);
    const polnoc = (t, plus) => { const [r, m, d] = czesci(t); return zLokalnego(r, m, d + (plus || 0), 0, 0); };
    if (okno.od === polnoc(dniOkresu.od) && okno.do === polnoc(dniOkresu.do, 1)) return '';
    const pl = t => `${String(t).slice(8, 10)}.${String(t).slice(5, 7)}`;
    return dniOkresu.od === dniOkresu.do ? `cały dzień ${pl(dniOkresu.od)}` : `całe dni ${pl(dniOkresu.od)}–${pl(dniOkresu.do)}`;
  }

  const pamiec = new Map(), wToku = new Set();
  function wczytaj(hala, od, do_, ponow) {
    if (!hala || typeof hala.zapytaj !== 'function') return { brakTrasy: true };
    const klucz = `${od}|${do_}`, c = pamiec.get(klucz);
    if ((!c || Date.now() - c.kiedy > TTL_MS) && !wToku.has(klucz)) {
      wToku.add(klucz);
      hala.zapytaj('GET', `/api/v1/panel/kpi-zakladu?od=${encodeURIComponent(od)}&do=${encodeURIComponent(do_)}`)
        .then(d => pamiec.set(klucz, { dane: d || {}, kiedy: Date.now() }))
        .catch(e => pamiec.set(klucz, e && e.kod === 404 ? { brakTrasy: true, kiedy: Date.now() }
          : { blad: (e && e.kod && e.message) || 'Wskaźniki zakładu wymagają połączenia z serwerem.', kiedy: Date.now() - TTL_MS + 30000 }))
        .then(() => { wToku.delete(klucz); if (typeof ponow === 'function') ponow(); });
    }
    return c || null;
  }

  function czescPlan(a) {
    const p = (a && a.plan) || {};
    const typy = (a && a.typy) || [];
    let html = kafelki([
      kafel('Plan przeglądów', zProc(p.proc), !p.wszystkie ? 'brak przeglądów w okresie' : p.proc === null || p.proc === undefined ? `${p.wszystkie} w okresie, terminy jeszcze nie minęły`
        : `${p.wTerminie} w terminie z ${p.wTerminie + (p.poTerminie || 0) + (p.opoznione || 0) + (p.usunietePoTerminie || 0)} rozliczonych`, stanProc(p.proc === undefined ? null : p.proc, 90), 'plan_przegladow'),
      kafel('Po terminie', p.poTerminie || 0, '', ileKlasa(p.poTerminie), 'kpiz_przeglady_po_terminie'),
      kafel('Opóźnione teraz', p.opoznione || 0, '', ileKlasa(p.opoznione, 'pilne'), 'kpiz_przeglady_opoznione'),
      kafel('Otwarte', p.otwarte || 0, '', ileKlasa(p.otwarte), 'kpiz_przeglady_otwarte'),
    ]);
    const suma = typy.reduce((s, t) => s + (t.liczba || 0), 0);
    html += typy.length ? `<h4 class="wyniki-tytul">Typy usterek</h4>${tabela(['Typ', 'Awarie', 'Udział'], typy.map(t => [t.nazwa || t.kod, t.liczba, zProc(proc(t.liczba, suma))]), 'bez-dzialu kpi-typy')}`
      : `<p class="slaby">${p.wszystkie ? 'Brak usterek w tym okresie.' : 'Brak przeglądów i usterek w tym okresie.'}</p>`;
    return html;
  }

  function czescDyscyplina(d) {
    const x = d || {};
    const pt = proc(x.w_terminie || 0, (x.w_terminie || 0) + (x.po_terminie || 0));
    let html = kafelki([
      kafel('Zadania w terminie', zProc(pt), x.zadania ? `${x.w_terminie} z ${(x.w_terminie || 0) + (x.po_terminie || 0)} ocenionych` : 'brak zadań', stanProc(pt), 'kpiz_terminowosc'),
      kafel('Przepadłe zadania', x.przepadle || 0, '', ileKlasa(x.przepadle, 'pilne'), 'kpiz_przepadle'),
      kafel('Zmiany bez raportu', `${x.bez_raportu || 0}/${x.zmiany || 0}`, '', ileKlasa(x.bez_raportu, 'pilne'), 'kpiz_bez_raportu'),
      kafel('„Nie mogę”', x.nie_moge || 0, '', ileKlasa(x.nie_moge), 'kpiz_nie_moge'),
    ]);
    const rodzaje = (x.nie_moge_rodzaje || []).filter(r => r && (r.ile || r.liczba));
    if (rodzaje.length) html += tabela(['Powód „Nie mogę”', 'Ile razy'], rodzaje.map(r => [r.nazwa || r.kod || r.rodzaj, r.ile || r.liczba]), 'bez-dzialu kpi-nie-moge');
    return html;
  }

  function czescJakosc(j) {
    const x = j || {};
    let html = kafelki([
      kafel('Próby', x.proby || 0, x.sprawdzone ? `${x.sprawdzone} sztuk sprawdzonych` : '', ileKlasa(x.proby), 'proby_okresu'),
      kafel('Braki', x.braki_proc === null || x.braki_proc === undefined ? '—' : `${String(x.braki_proc).replace('.', ',')} %`, x.braki ? `${x.braki} sztuk` : '', x.braki ? 'pilne' : 'zero', 'braki'),
      kafel('Partie brakowe', `${x.partie_brakowe || 0}/${x.partie || 0}`, '', ileKlasa(x.partie_brakowe, 'pilne'), 'kpiz_partie'),
      kafel('Alerty jakości', x.alerty || 0, x.alerty_aktywne ? `${x.alerty_aktywne} aktywne` : '', ileKlasa(x.alerty_aktywne, 'pilne'), 'kpiz_alerty'),
    ]);
    const wady = x.wady || [];
    if (wady.length) html += `<h4 class="wyniki-tytul">Najczęstsze wady</h4>${tabela(['Wada', 'Ilość', 'Udział'], wady.map(w => [w.nazwa, w.ilosc, zProc(w.proc)]), 'bez-dzialu kpi-wady')}`;
    return html;
  }

  function czescMagazyn(m) {
    const x = m || {};
    const pt = proc(x.w_terminie || 0, (x.w_terminie || 0) + (x.po_terminie || 0));
    return kafelki([
      kafel('Załadunki w terminie', zProc(pt), x.zaladunki ? `${x.zaladunki} załadunków` : 'brak załadunków', stanProc(pt), 'kpiz_zaladunki_termin'),
      kafel('Otwarte załadunki', x.otwarte || 0, '', ileKlasa(x.otwarte), 'kpiz_zaladunki_otwarte'),
      kafel('Odwołane', x.odwolane || 0, '', ileKlasa(x.odwolane), 'kpiz_zaladunki_odwolane'),
      kafel('WZ bez zdjęcia', `${x.wz_bez_zdjecia || 0}/${x.wz || 0}`, '', ileKlasa(x.wz_bez_zdjecia, 'pilne'), 'kpiz_wz_bez_zdjecia'),
    ]);
  }

  function czescRcp(r) {
    if (!r) return '<p class="slaby">RCP nie jest jeszcze włączone na tym serwerze.</p>';
    let html = kafelki([
      kafel('Dni pracy', r.dni || 0, '', ileKlasa(r.dni), 'kpiz_rcp_dni'),
      kafel('Niezatwierdzone dni', r.niezatwierdzone || 0, '', ileKlasa(r.niezatwierdzone, 'pilne'), 'kpiz_rcp_niezatwierdzone'),
      kafel('Spóźnienia', r.spoznienia || 0, r.spoznienia_min ? `razem ${godziny(r.spoznienia_min)}` : '', ileKlasa(r.spoznienia, 'pilne'), 'kpiz_rcp_spoznienia'),
      kafel('Nadgodziny', godziny(r.nadgodziny_min), '', ileKlasa(r.nadgodziny_min), 'kpiz_rcp_nadgodziny'),
      kafel('Bez odbicia wyjścia', r.bez_wyjscia || 0, '', ileKlasa(r.bez_wyjscia, 'pilne'), 'kpiz_rcp_bez_wyjscia'),
    ]);
    const osoby = r.osoby || [];
    if (osoby.length) html += tabela(['Osoba', 'Spóźnienia', 'Czas spóźnień', 'Nadgodziny', 'Bez wyjścia'],
      osoby.map(o => [o.nazwa, o.spoznienia, godziny(o.spoznienia_min), godziny(o.nadgodziny_min), o.bez_wyjscia]), 'bez-dzialu kpi-rcp');
    return html;
  }

  /* Części KPI → Zakład w kolejności ekranu. Kody = kotwice (data-kotwica) w index.html. */
  function czesci(dane) {
    const d = dane || {};
    return [
      { kod: 'przeglady', tytul: 'Przeglądy i usterki', html: czescPlan(d.awarie) },
      { kod: 'kj', tytul: 'Kontrola jakości', html: czescJakosc(d.jakosc) },
      { kod: 'dyscyplina', tytul: 'Dyscyplina zmian', html: czescDyscyplina(d.dyscyplina) },
      { kod: 'magazyn', tytul: 'Magazyn i spedycja', html: czescMagazyn(d.magazyn) },
      { kod: 'rcp', tytul: 'Czas pracy (RCP)', html: czescRcp(d.rcp) },
    ];
  }

  const api = { dni, dopisekDni, wczytaj, czesci, godziny };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PanelKpiZakladu = api;
})(typeof window !== 'undefined' ? window : globalThis);
