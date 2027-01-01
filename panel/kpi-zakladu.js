/* GK Produkcja — Panel → KPI: wskaźniki całego zakładu z huba (GET /api/v1/panel/kpi-zakladu, panel/serwer/kpi_zakladu.py) do tematów
   „Awarie i przeglądy” (plan przeglądów, typy usterek), „Jakość” (partie i alerty — próby, braki i wady daje wskazniki.js) i „Magazyn”.
   Serwer dalej liczy też dyscyplinę i RCP (endpoint bez zmian); od 1.01.2027 pokazuje je temat „Praca osób” i „Czas pracy”
   (praca-osob.js) — na osobę i z filtrami, więc tu ich nie powtarzamy. Tu tylko pamięć na 5 min i HTML (tokeny, gk-kafelki).
   API:
     PanelKpiZakladu.wczytaj(hala, od, do, ponow) → null (liczy się) | { dane } | { blad } | { brakTrasy }   (od, do — dni zakładu, włącznie)
     PanelKpiZakladu.czesci(dane) → [{ kod, tytul, html }] (czysta funkcja) */
(function (global) {
  'use strict';
  const TTL_MS = 5 * 60 * 1000;
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const proc = (a, b) => (b ? Math.round(a * 100 / b) : null);
  const zProc = v => (v === null || v === undefined ? '—' : `${v} %`);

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

  /* Właściciel 20.12 („Zostaw jeden kafel”): próby, braki w próbach i wady pokazuje wyżej część „Jakość” (wskazniki.js — kafle
     `braki` i `proby_okresu` z „i” oraz koło „Wady w próbach” z pełną listą). Tu tylko to, czego tam nie ma: partie i alerty.
     Serwer dalej wysyła proby/braki/wady (endpoint bez zmian) — ekran ich nie powtarza. */
  function czescJakosc(j) {
    const x = j || {};
    return kafelki([
      kafel('Partie brakowe', `${x.partie_brakowe || 0}/${x.partie || 0}`, '', ileKlasa(x.partie_brakowe, 'pilne'), 'kpiz_partie'),
      kafel('Alerty jakości', x.alerty || 0, x.alerty_aktywne ? `${x.alerty_aktywne} aktywne` : '', ileKlasa(x.alerty_aktywne, 'pilne'), 'kpiz_alerty'),
    ]);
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

  /* Części tematów KPI (wyniki-widok.js): przeglady → „Awarie i przeglądy”, kj → „Jakość”, magazyn → „Magazyn”. */
  function czesci(dane) {
    const d = dane || {};
    return [
      { kod: 'przeglady', tytul: 'Przeglądy i usterki', html: czescPlan(d.awarie) },
      { kod: 'kj', tytul: 'Kontrola jakości', html: czescJakosc(d.jakosc) },
      { kod: 'magazyn', tytul: 'Magazyn i spedycja', html: czescMagazyn(d.magazyn) },
    ];
  }

  const api = { wczytaj, czesci };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PanelKpiZakladu = api;
})(typeof window !== 'undefined' ? window : globalThis);
