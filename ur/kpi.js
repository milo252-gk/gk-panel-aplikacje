/* Statystyki Utrzymania Ruchu (do 2026-12-11 „Wskaźniki”/„KPI” — decyzja właściciela 10.12: wszędzie „Statystyki”; adres #kpi bez zmian): MTTR, MTBF, czas reakcji, przestój; top maszyn, linie, typy
   usterek i wykonanie planu przeglądów.

   Do 30 dni liczy telefon z tego, co ma (URWidok.kpi na hala.obiekty('awaria')) — działa
   też bez sieci. Dłuższe okresy liczy hub (ur/serwer/rozszerzenie.py, GET /api/v1/ur/kpi),
   bo telefon trzyma tylko 30 dni. Obie strony liczą według tych samych definicji
   (KONTRAKT §6.1, D8), pilnowanych wspólnymi wektorami ur/testy/wektory-kpi.json.
   D47: „Zakres” — dowolne dni od–do (najwyżej 366, pamiętane do końca dnia zakładu), a przy każdym kafelku „i”
   z definicją — te same teksty co Panel → Statystyki (wspolne/klient/miary.js).                                  */

(function (global) {
  'use strict';

  const UR = global.UR, W = UR.W, hala = UR.hala, esc = UR.esc;
  const M = global.HalaMiary;
  const pamiecZakresu = M.pamiecZakresu('ur', () => hala.teraz());
  let bladZakresu = '';
  let wpisane = null;                      // daty wpisywane, jeszcze bez „Pokaż” — przerysowanie po zdarzeniu ich nie kasuje
  const KLUCZ = 'hala.ur.kpi';
  const ustawienia = {
    czytaj() { try { return JSON.parse(localStorage.getItem(KLUCZ) || '{}'); } catch (e) { return {}; } },
    zapisz(v) { try { localStorage.setItem(KLUCZ, JSON.stringify(v)); } catch (e) { /* bez pamięci też działa */ } },
  };
  const zHuba = new Map();          // 'okres|linia|maszyna' → {wynik, kiedy} — żeby przerysowanie nie pytało huba co sekundę
  // U2 (audyt 11.12): „< 1 min” jak Panel (HalaMiary.czas) — naprawa w 20 s pokazywała „0 min”, jak brak danych.
  const czas = v => M.czas(v);
  // U1: nazwy kafelków z HalaMiary.DEFINICJE — te same słowa co Panel → Statystyki.
  const nazwa = klucz => esc(M.DEFINICJE[klucz].nazwa);

  // Kafelek GK (blok GK-KAFELKI w hala.css, właściciel 2026-12-07 — zamiast osobnych białych kart): podpis wersalikami nad liczbą, dłuższy
  // opis pod liczbą (<small>), „i” w prawym górnym rogu (dotknięcie — dymek z definicją), cały kafelek z tą samą definicją w title (mysz).
  // Stan = tylko kolor liczby: przestój → pilne (czerwony; dawniej klasa „alarm”), plan przeglądów poniżej 90 % → uwaga (bursztyn).
  const tytul = klucz => `title="${esc(M.title(klucz))}"`;
  const kafel = (klucz, klasa, podpis, liczba, opis) => `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}" ${tytul(klucz)}><span class="etykieta">${podpis}</span><b>${liczba}</b>${opis ? `<small>${opis}</small>` : ''}${M.przycisk(klucz)}</div>`;
  function kafle(k, plan) {
    return `<div class="gk-kafelki hala-kafelki kafle-liczb">
      ${kafel('awarie', '', nazwa('awarie'), k.liczba, `zakończone ${k.zakonczone} · ${W.wieleLinii(hala.slowniki) ? 'zatrzymania linii' : 'zatrzymania maszyn'} ${k.zatrzymania}`)}
      ${kafel('mttr', '', nazwa('mttr'), esc(czas(k.mttrMs)), 'od zgłoszenia')}
      ${kafel('mtbf', '', nazwa('mtbf'), esc(czas(k.mtbfMs)), 'czas pracy między awariami zatrzymującymi')}
      ${kafel('reakcja', '', nazwa('reakcja'), esc(czas(k.reakcjaMs)), 'do przyjęcia')}
      ${kafel('przestoj', k.przestojMs ? 'pilne' : '', nazwa('przestoj'), esc(czas(k.przestojMs)), '')}
      ${plan ? kafel('plan_przegladow', plan.proc !== null && plan.proc < 90 ? 'uwaga' : '', `${nazwa('plan_przegladow')}${plan.tylko30 ? ' (30 dni)' : ''}`, plan.proc === null ? '—' : plan.proc + ' %',
        `w terminie ${plan.wTerminie}/${plan.wTerminie + plan.poTerminie + plan.opoznione + plan.usunietePoTerminie}${plan.usunietePoTerminie ? ` · usunięte po terminie ${plan.usunietePoTerminie}` : ''}`) : ''}
    </div>`;
  }

  function tabelaMaszyn(lista) {
    if (!lista.length) return '<p class="pusto">Brak awarii w tym okresie</p>';
    const maks = Math.max(1, ...lista.map(m => m.przestojMs));
    // Test 1–9.12: pięć kolumn nie mieści się na najwęższym telefonie — tabela przewija się w swoim pudełku, nie cała strona.
    return `<div class="tabela-przewijana"><table class="tabela"><thead><tr><th>Maszyna</th><th class="liczba">Awarie</th><th class="liczba">Przestój</th><th class="liczba" title="Średni czas naprawy (MTTR)">Naprawa</th><th class="liczba" title="${esc(Hala.OPIS_MTBF)}">Między awariami</th></tr></thead>
      <tbody>${lista.slice(0, 10).map(m => `<tr><td><b>${esc(m.nazwa)}</b> <span class="slaby">${esc(m.kod)}</span>
        <div class="slupek-poziomy" style="width:${Math.round(m.przestojMs * 100 / maks)}%"></div></td>
        <td class="liczba">${m.liczba}</td><td class="liczba">${esc(czas(m.przestojMs))}</td><td class="liczba">${esc(czas(m.mttrMs))}</td><td class="liczba">${esc(czas(m.mtbfMs))}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function tabelaLinii(lista) {
    if (!lista.length) return '';
    return `<table class="tabela"><thead><tr><th>Linia</th><th class="liczba">Awarie</th><th class="liczba">Przestój</th><th class="liczba" title="Średni czas naprawy (MTTR)">Naprawa</th></tr></thead>
      <tbody>${lista.map(l => `<tr><td>${esc(l.nazwa)}</td><td class="liczba">${l.liczba}</td><td class="liczba">${esc(czas(l.przestojMs))}</td><td class="liczba">${esc(czas(l.mttrMs))}</td></tr>`).join('')}</tbody></table>`;
  }

  function tabelaTypow(lista, stale) {
    if (!lista.length) return '';
    const maks = Math.max(1, ...lista.map(t => t.liczba));
    return `<table class="tabela"><tbody>${lista.map(t => `<tr><td>${esc(t.kod === 'brak' ? 'Bez klasyfikacji' : W.nazwaZeStalej(stale, 'typy_usterek', t.kod))}
      <div class="slupek-poziomy" style="width:${Math.round(t.liczba * 100 / maks)}%"></div></td><td class="liczba">${t.liczba}</td></tr>`).join('')}</tbody></table>`;
  }

  // Właściciel 19.12: Statystyki = zakładka „Dział” w KPI — w menu podświetlone „KPI” (zakladka: 'wyniki').
  UR.ekran('kpi', {
    zakladka: 'wyniki',
    rysuj(el) {
      // R3 (2026-11-09): KPI ogląda kierownik zakładu i administrator (zakładka schowana pozostałym) — stary adres #kpi
      // u lidera UR albo mechanika nic nie liczy i nie pyta serwera.
      if (!UR.mozeKpi()) { el.innerHTML = '<p class="pusto">KPI działu ogląda Lider Utrzymania Ruchu, Kierownik zakładu, Prezes i Menedżer.</p>'; return; }
      const k = UR.kontekst();
      const u = Object.assign({ okres: 'miesiac', linia: '', maszyna: '' }, ustawienia.czytaj());
      u.okres = W.KOD_Z_PAMIECI[u.okres] || u.okres;           // stare 7/30/90 dni z pamięci telefonu → Tydzień / Miesiąc (klucz bez zmian)
      if (u.okres !== 'zakres' && !W.OKRESY.some(o => o.kod === u.okres)) u.okres = 'miesiac';
      // Filtr z pamięci telefonu sprawdzony ze słownikami: linia/maszyna, której już nie ma, dawała same zera przy
      // liście „Wszystkie” (audyt 2026-10-12). Przy jednej linii filtra linii nie ma (D51).
      const wiele = W.wieleLinii(k.slowniki);
      Object.assign(u, W.filtryKpi(u, k.slowniki));
      // „Zakres” tylko z dziś (HalaMiary.pamiecZakresu); jutro Statystyki wracają do Miesiąca (jak Panel).
      const zd = pamiecZakresu.czytaj();
      if (u.okres === 'zakres' && !zd.wybrany) u.okres = 'miesiac';
      const zakres = M.zakres(zd.od, zd.do);
      if (u.okres === 'zakres' && zakres.blad) bladZakresu = zakres.blad;
      const okres = W.okresKpi(u.okres, k.teraz, zakres.blad ? null : zakres, u.okres === 'zmiana' ? hala.zmianaTeraz() : null);
      // Telefon trzyma przeglądy z ~30 dni: dla dłuższych okresów kafel planu mówi uczciwie „30 dni”,
      // zamiast pokazywać miesiąc pod etykietą roku (błąd z przeglądu kodu); zakres w całości starszy — bez kafla.
      const okno = W.oknoPlanuKpi(okres, k.teraz);
      const plan = okno ? Object.assign(W.wykonaniePlanu({ przeglady: hala.obiekty('przeglad'), od: okno.od, do: okno.do, teraz: k.teraz }),
        { tylko30: okno.tylko30 }) : null;
      // Okno w kluczu: Ta zmiana / Dziś / Miesiąc przesuwają się z czasem — wynik z serwera z wczoraj nie może zostać pod „Dziś”.
      // „Rok” (i stare 7/30/90 dni) kończy się „teraz”, więc jego okno zmienia się co rysowanie — klucz to sam kod (inaczej wynik
      // z serwera nigdy by nie trafił i ekran stał na „Liczę na serwerze…”; złapane testem R3 11.12).
      const klucz = `${/^\d+$/.test(okres.kod) ? okres.kod : `${okres.od}~${okres.do}`}|${u.linia}|${u.maszyna}`;
      let wynik = null, zrodlo = '';
      if (!okres.zHuba) {
        // stale (priorytety z „zatrzymuje”) — bez nich telefon liczył 0 zatrzymań, a hub (90 dni, rok) i Panel prawdziwą
        // liczbę: te same KPI różniły się zależnie od okresu (D37: jedne liczby; przegląd 2026-10-07).
        wynik = W.kpi({ awarie: hala.obiekty('awaria'), od: okres.od, do: okres.do, teraz: k.teraz, linia: u.linia || null, maszyna: u.maszyna || null,
                        slowniki: k.slowniki, stale: k.stale });
        zrodlo = 'Policzone na tym urządzeniu.';
      } else if (zHuba.has(klucz)) {
        wynik = zHuba.get(klucz).wynik;
        zrodlo = `Policzone na serwerze o ${W.godzina(zHuba.get(klucz).kiedy)}.`;
      }
      const maszyny = W.maszyny(k.slowniki).filter(m => !u.linia || m.linia === u.linia);
      el.innerHTML = `<h1>KPI</h1>${UR.zakladkiKpi('kpi')}
        <div class="filtry">
          <div class="wybor okresy-kpi" id="okres">${W.OKRESY.map(o => `<button type="button" data-okres="${o.kod}" aria-pressed="${u.okres === o.kod}">${esc(o.nazwa)}</button>`).join('')}<button type="button" data-okres="zakres" aria-pressed="${u.okres === 'zakres'}">Zakres</button></div>
          <div class="filtry-listy">
            ${wiele ? `<select id="f-linia" aria-label="Linia"><option value="">Wszystkie linie</option>${W.linie(k.slowniki).map(l => `<option value="${esc(l.kod)}" ${u.linia === l.kod ? 'selected' : ''}>${esc(l.nazwa)}</option>`).join('')}</select>` : ''}
            <select id="f-maszyna" aria-label="Maszyna"><option value="">Wszystkie maszyny</option>${maszyny.map(m => `<option value="${esc(m.kod)}" ${u.maszyna === m.kod ? 'selected' : ''}>${esc(m.nazwa)}</option>`).join('')}</select>
          </div>
        </div>
        <div id="kpi-zakres">${u.okres === 'zakres' ? M.poleZakresu(wpisane || zd, bladZakresu) : ''}</div>
        ${u.okres === 'zakres' && !bladZakresu ? `<p class="slaby">Zakres: ${esc(okres.nazwa)}</p>` : u.okres === 'zmiana' && okres.nazwa !== 'Ta zmiana' ? `<p class="slaby">${esc(okres.nazwa)}</p>` : ''}
        <div id="wynik-kpi">${bladZakresu && u.okres === 'zakres' ? '' : wynik ? `${kafle(wynik, plan)}
          <h2>Maszyny — najdłuższy przestój</h2>${tabelaMaszyn(wynik.maszyny)}
          ${u.linia || !wiele ? '' : `<h2>Linie</h2>${tabelaLinii(wynik.linie)}`}
          <h2>Typy usterek</h2>${tabelaTypow(wynik.typy, k.stale)}
          <p class="slaby stopka">${esc(zrodlo)} MTTR: od zgłoszenia do „Zakończona przez Utrzymanie Ruchu”. Przestój: do potwierdzenia lidera. Odwołane się nie liczą.</p>`
          : `<p class="pusto" id="kpi-hub">${UR.online() ? 'Liczę na serwerze…' : 'Dłuższe okresy liczy serwer — potrzebna sieć. Bez sieci wybierz Tydzień albo Dziś.'}</p>`}</div>
        <div id="eksport-csv"></div>`;
      // Kierownik zakładu i administrator: awarie do Excela za dowolny okres (wspólny pasek ../wspolne/eksport.js, D32, R3).
      global.HalaEksport.rysuj(el.querySelector('#eksport-csv'), hala, { rodzaje: ['awarie'], komunikat: (t, r) => UR.komunikat(t, r) });
      el.querySelector('#okres').addEventListener('click', ev => {
        const b = ev.target.closest('[data-okres]');
        if (!b) return;
        bladZakresu = '';
        wpisane = null;
        pamiecZakresu.zapisz({ od: zd.od, do: zd.do, wybrany: b.dataset.okres === 'zakres' });
        ustawienia.zapisz(Object.assign(u, { okres: b.dataset.okres }));
        UR.odswiez('wymus');
      });
      // „Pokaż”: od ≤ do, najwyżej 366 dni — błąd zostaje przy polach (bez liczb poprzedniego zakresu).
      const fz = el.querySelector('#kpi-zakres form');
      if (fz) fz.addEventListener('change', () => { wpisane = { od: fz.od.value, do: fz.do.value }; });
      if (fz) fz.addEventListener('submit', ev => {
        ev.preventDefault();
        const z = M.zakres(fz.od.value, fz.do.value);
        bladZakresu = z.blad || '';
        wpisane = null;
        pamiecZakresu.zapisz({ od: fz.od.value, do: fz.do.value, wybrany: true });
        UR.odswiez('wymus');
      });
      M.podlacz(el);
      // Telefon: wybrany okres cały widoczny w przewijanym rzędzie (jak Panel i Moje wyniki).
      if (global.HalaWyniki && global.HalaWyniki.pokazWybranyOkres) global.HalaWyniki.pokazWybranyOkres(el.querySelector('#okres'));
      if (wiele) el.querySelector('#f-linia').addEventListener('change', ev => { ustawienia.zapisz(Object.assign(u, { linia: ev.target.value, maszyna: '' })); UR.odswiez('wymus'); });
      el.querySelector('#f-maszyna').addEventListener('change', ev => { ustawienia.zapisz(Object.assign(u, { maszyna: ev.target.value })); UR.odswiez('wymus'); });
      if (okres.zHuba && !wynik && UR.online() && !(u.okres === 'zakres' && bladZakresu)) pobierz(klucz, okres, u);
    },
  });

  const wToku = new Set();
  const bledy = new Map();                   // klucz → {tekst, do} — po błędzie huba nie pytamy przy każdym zdarzeniu
  async function pobierz(klucz, okres, u) {
    if (wToku.has(klucz)) return;            // przerysowanie w trakcie pytania huba nie pyta drugi raz
    const b = bledy.get(klucz);
    if (b && Date.now() < b.do) { const p = document.getElementById('kpi-hub'); if (p) p.textContent = b.tekst; return; }
    wToku.add(klucz);
    const q = new URLSearchParams({ od: okres.od, do: okres.do });
    if (u.linia) q.set('linia', u.linia);
    if (u.maszyna) q.set('maszyna', u.maszyna);
    try {
      const wynik = await UR.zapytaj('GET', `/api/v1/ur/kpi?${q}`);
      zHuba.set(klucz, { wynik, kiedy: hala.teraz() });
      // Po 5 min liczymy od nowa (nowe awarie), ale nie przy każdym przerysowaniu.
      setTimeout(() => zHuba.delete(klucz), 5 * 60000);
      UR.odswiez('wymus');
    } catch (e) {
      const p = document.getElementById('kpi-hub');
      // W.bladZapytania, nie komunikat logowania: było „…Sprawdź sieć i spróbuj jeszcze raz. Spróbuj za minutę.” (audyt 2026-10-12).
      const tekst = e.kod === 403 ? 'To konto nie widzi KPI działu z serwera.' : `Serwer nie policzył KPI: ${W.bladZapytania(e)} Spróbuj za minutę.`;
      bledy.set(klucz, { tekst, do: Date.now() + 60000 });
      if (p) p.textContent = tekst;
    } finally {
      wToku.delete(klucz);
    }
  }
})(window);
