/* Panel Zarządczy GK — zakładka RCP (rejestracja czasu pracy). Tylko kierownik zakładu i admin (serwer też odmawia: 403).

   10.12 (właściciel): pierwszy ekran to „Dziś” (kto w pracy, kto wyszedł, kogo brakuje, dzisiejsze odbicia); w RCP są wszystkie osoby
   z kontem GK oprócz Prezesa (lista osób z serwera — GET karty → `osoby`); biuro, kierowcy i kadra pracują bez zmian (odniesienie: godziny
   biura); czas kadry zatwierdza tylko Menedżer.

   Odbicia robi terminal na hali (terminal.html, konto „ekran”); tu kierownik widzi dni, zatwierdza je albo poprawia, przypisuje
   breloki i pobiera plik dla płac. Godziny liczy SERWER (gk_rcp.py) — Panel nic nie liczy, tylko pokazuje i woła
   /api/v1/panel/rcp/…. Surowe odbicia nigdy się nie zmieniają: korekta to nowy wpis z powodem, anulowanie zostawia ślad.

   Zakładka rysuje się RAZ i odświeża tylko na polecenie (zmiana okresu/filtra, akcja, „Odśwież”, co minutę) — Panel woła
   rysuj() przy każdym zdarzeniu z huba i nie może zamazywać wpisywanego tekstu. Czyste funkcje: W.rcp* (widok.js). */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, esc } = P;

  const S = { czesc: 'dzis', dzis: null, osoby: null, od: '', do: '', filtr: 'do_zatwierdzenia', szukaj: '', dni: null, potwierdzenia: [], karty: null, wnioski: null, nieznane: null, pule: null, brak: null, lista: null, grafik: null, tydzien: '', blad: '', otwarte: new Set(),
              eksport: { format: 'csv', wszystkie: false },
              // czytelność 2 — RCP: dzień Grafiku na telefonie (W.rcpDzienGrafiku) i rozwinięte „Jak to działa” (przetrwa odświeżenie co minutę)
              dzienGrafiku: '', jakOtwarte: new Set() };
  let korzen = null, wczytuje = false, ostatnieOdswiezenie = 0;
  const ODSWIEZ_MS = 60000;

  const api = (metoda, sciezka, cialo) => hala.zapytaj(metoda, '/api/v1/panel/rcp/' + sciezka, cialo);
  // 1.44.0 (właściciel 2026-11-26): Prezes — RCP tylko do podglądu: lista dni (godziny, spóźnienia, braki odbić) bez zatwierdzania,
  // korekt, grafiku, breloków i wniosków. Od 2026-12-11 („Tak, Prezes pobiera RCP”) pobiera te same pliki co Kierownik zakładu:
  // lista dni do Excela/PDF i „Plik dla płac” (GET rcp/eksport). Serwer odmawia mu każdego POST i GET poza dniami, brakami odbić i plikiem.
  const podglad = () => !!(hala.pracownik && Hala.jestPrezesem(hala.pracownik.role));
  // 10.12: Menedżer (rola admin) — jedyny, kto zatwierdza czas kadry i zmienia godziny biura (serwer: 403 dla innych).
  const menedzer = () => !!(hala.pracownik && (hala.pracownik.role || []).includes('admin'));
  const tekstBledu = e => (e && e.odHuba && e.message) ? e.message : P.komunikatBledu(e);

  // ---- daty (dni zakładu jako „RRRR-MM-DD”; rachunek w UTC, żeby strefa przeglądarki nie przesuwała dnia)
  const dodajDni = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const poniedzialek = iso => { const d = new Date(iso + 'T00:00:00Z'); return dodajDni(iso, -((d.getUTCDay() + 6) % 7)); };
  const DNI_TYG = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];

  // ---- dane
  async function wczytaj() {
    if (wczytuje) return;
    wczytuje = true;
    try {
      if (!S.od) Object.assign(S, W.rcpOkres(hala.teraz()));
      if (S.czesc === 'dzis') S.dzis = await api('GET', 'dzis');
      if (S.czesc === 'dni' || S.czesc === 'zestawienie' || S.dni === null) {
        const r = await api('GET', `dni?od=${S.od}&do=${S.do}`);
        // 12.12 (właściciel): nieobecności z „Urlopów” — nowe pole serwera; S.dni to dni już z nimi (starszy serwer bez pola — bez zmian).
        S.dni = W.rcpZNieobecnosciami(r.dni, r.nieobecnosci); S.potwierdzenia = r.potwierdzenia || [];
      }
      if (!podglad() && (S.czesc === 'karty' || S.czesc === 'grafik' || S.karty === null)) {
        const r = await api('GET', 'karty');
        S.karty = r.karty;
        if (r.osoby) S.osoby = r.osoby;        // 10.12: pełna lista osób RCP z serwera (starszy hub bez pola — lista z /slowniki)
      }
      if (!podglad() && (S.czesc === 'wnioski' || S.wnioski === null)) S.wnioski = (await api('GET', 'wnioski')).wnioski;
      if (S.czesc === 'wnioski' && !podglad()) S.pule = await api('GET', 'pule');
      if (S.czesc === 'karty') S.nieznane = (await api('GET', 'nieznane')).nieznane;
      if (S.czesc === 'dni') S.brak = await api('GET', 'brak-odbic');
      if (S.czesc === 'grafik') {
        if (!S.tydzien) S.tydzien = poniedzialek(W.dzienZakladu(hala.teraz()));
        S.grafik = await api('GET', `grafik?od=${S.tydzien}&do=${dodajDni(S.tydzien, 6)}`);
      }
      S.blad = '';
    } catch (e) { S.blad = tekstBledu(e); }
    finally { wczytuje = false; ostatnieOdswiezenie = Date.now(); rysujTresc(); }
  }

  // ---- widok „Dni”
  const znacznik = (tekst, rodzaj) => `<span class="znacznik ${rodzaj || 'neutral'}">${esc(tekst)}</span>`;
  const nazwaRodzaju = r => (r === 'wyjscie' ? 'wyjście' : 'wejście');
  const dzisIso = () => new Date().toISOString();

  // Potwierdzenie Lidera/Mistrza (D96): kto, o której, notatka zmiany i uwaga przy tej osobie. To nie jest zatwierdzenie dnia.
  function sprawdzone(w) {
    const p = (S.potwierdzenia || []).find(x => x.dzien === w.dzien && x.osoby.some(o => o.id === w.pracownik));
    if (!p) return '';
    const uwaga = (p.osoby.find(o => o.id === w.pracownik) || {}).uwaga;
    return `<div class="rcp-sprawdzone">${P.ik('osoba', 14)}Sprawdzone przez Lidera: <b>${esc(p.kto)}</b>, ${esc(W.godzina(p.kiedy))} — ${esc(p.notatka)}${uwaga ? `<span class="slaby"> · przy osobie: ${esc(uwaga)}</span>` : ''}</div>`;
  }

  function wierszDnia(w) {
    const otwarty = S.otwarte.has(w.klucz);
    const zat = w.status === 'zatwierdzony', wPracy = w.status === 'w_pracy';
    // Przegląd 5.12 (R5): własny wiersz zalogowanej osoby bez Zatwierdź/Wycofaj/korekty/Anuluj — tylko napis (W.rcpAkcjeDnia).
    const a = W.rcpAkcjeDnia(w, { ja: hala.pracownik && hala.pracownik.id, podglad: podglad(), menedzer: menedzer() });
    const nad = [w.ponadNorme && `ponad 8 h: ${w.ponadNorme}`, w.wDzienWolny && `${w.dzienWolny || 'dzień wolny'}: ${w.wDzienWolny}`, w.nocne && `nocne: ${w.nocne}`]
      .filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('');
    const odbicia = w.odbicia.map(o => `<li>${esc(W.godzina(o.czas))} — ${esc(nazwaRodzaju(o.rodzaj))}
        <span class="slaby">${o.zrodlo === 'korekta' ? `· ręcznie: ${esc(o.powod || '')}` : '· terminal'}</span>
        ${!a.anuluj || !o.id ? '' : `<button type="button" class="maly" data-akcja="anuluj" data-odbicie="${esc(o.id)}">Anuluj odbicie</button>`}</li>`).join('');
    return `<article class="zlecenie rcp-dzien" data-klucz="${esc(w.klucz)}" data-pracownik="${esc(w.pracownik)}" data-dzien="${esc(w.dzien)}">
      <div class="opis">
        <div class="tytul"><b>${esc(w.nazwa)}</b> <span class="slaby">${esc(w.dzienOpis)}</span></div>
        <div class="szczegoly">${w.status === 'nieobecnosc' ? '' : `<span>${esc(w.godziny || '—')}</span><span><b>${esc(w.czas)}</b></span>`}${nad}
          ${zat ? znacznik(`Zatwierdzone (${w.zatwierdzil})`, 'ok') : ''}${w.nieobecnosc ? znacznik(w.nieobecnosc, 'info') + (w.nieobecnoscOpis && w.nieobecnoscOpis.toLowerCase() !== w.nieobecnosc.toLowerCase() && w.nieobecnosc.indexOf('Urlop ') !== 0 ? `<span class="slaby">${esc(w.nieobecnoscOpis)}</span>` : '') : ''}${w.zmiana ? znacznik('Zmiana ' + w.zmiana) : ''}${w.spoznienie ? znacznik(`Spóźnienie ${w.spoznienie} min`, 'uwaga') : ''}${wPracy ? znacznik('W pracy', 'uwaga') : ''}${w.uwagi.map(u => znacznik(u, 'uwaga')).join('')}${(w.biuro || []).map(u => `<span class="slaby">${esc(u)}</span>`).join('')}${w.poPolnocy ? `<span class="slaby">${esc(w.poPolnocy)}</span>` : ''}</div>
        ${sprawdzone(w)}
        ${otwarty ? `<div class="rcp-popraw">
          <ul class="rcp-odbicia">${odbicia}</ul>
          ${a.zablokowany ? '<p class="slaby">Dzień jest zatwierdzony — najpierw wycofaj zatwierdzenie, żeby go poprawić.</p>' : !a.korekta ? '' : `<form class="rcp-korekta" autocomplete="off">
            <label>Brakujące odbicie<select name="rodzaj"><option value="wyjscie">Wyjście</option><option value="wejscie">Wejście</option></select></label>
            <label>Kiedy<input name="czas" type="datetime-local" required></label>
            <label>Powód<input name="powod" maxlength="300" required placeholder="np. zapomniał odbić"></label>
            <button type="submit" class="glowny maly">Dodaj odbicie</button>
          </form>`}
        </div>` : ''}
      </div>
      <div class="akcje">
        ${a.napis ? `<span class="slaby rcp-wlasny">${esc(a.napis)}</span>` : ''}
        ${a.wycofaj ? '<button type="button" class="maly" data-akcja="wycofaj">Wycofaj</button>' : ''}
        ${a.zatwierdz ? `<button type="button" class="maly" data-akcja="zatwierdz">${esc(a.zatwierdz)}</button>` : ''}
        <button type="button" class="maly" data-akcja="popraw" aria-expanded="${otwarty}">${otwarty ? 'Zwiń' : 'Odbicia'}</button>
      </div></article>`;
  }

  // „Kto nie odbił”: na zmianie trwającej albo świeżo zakończonej — brak wejścia (plan jest, odbicia nie) i brak wyjścia.
  function brakOdbic() {
    const b = S.brak;
    if (!b || !b.zmiana || (!b.brak_wejscia.length && !b.brak_wyjscia.length)) return '';
    const lista = (naglowek, osoby, opis) => osoby.length ? `<p><b>${naglowek} · ${osoby.length}:</b> ${osoby.map(o => esc(o.nazwa) + (opis ? opis(o) : '')).join(', ')}</p>` : '';
    return `<div class="rcp-brak" role="status"><b>Zmiana ${esc(b.zmiana)} — brakujące odbicia</b>
      ${lista('Brak wejścia', b.brak_wejscia)}${lista('Brak wyjścia', b.brak_wyjscia, o => o.wejscie ? ` (wszedł ${esc(godzinaLok(o.wejscie))})` : '')}</div>`;
  }
  const godzinaLok = iso => { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  function trescDni() { return brakOdbic() + trescDniLista(); }

  // ---- widok „Dziś” (właściciel 2026-12-10: „gdzie zobaczę, kto kiedy się odbił?”) — pierwszy ekran RCP, tylko odczyt.
  // Odbicia przychodzą z terminala (terminal.html z kontem ekranu) — czytnik przy komputerze bez otwartego terminala niczego nie zapisuje.
  function trescDzis() {
    if (!S.dzis) return '<p class="pusto">Wczytuję…</p>';
    const d = W.rcpDzis(S.dzis);
    const osoba = o => `<li><b>${esc(o.nazwa)}</b> <span class="slaby">${esc(o.odniesienie)}</span>
        ${o.wejscie ? `<span>${esc(o.wejscie)}${o.wyjscie ? '–' + esc(o.wyjscie) : ''}</span>` : (o.start ? `<span class="slaby">od ${esc(o.start)}</span>` : '')}
        ${o.dzis ? `<span>dziś ${esc(o.dzis)}</span>` : ''}<span class="slaby">miesiąc ${esc(o.miesiac)}</span>
        ${o.spoznienie ? znacznik(`Spóźnienie ${o.spoznienie} min`, 'uwaga') : ''}${o.uwagi.map(u => `<span class="slaby">${esc(u)}</span>`).join('')}</li>`;
    const grupa = (tytul, lista, klasa) => `<section class="rcp-dzis-grupa${klasa ? ' ' + klasa : ''}"><h3>${esc(tytul)} · ${lista.length}</h3>
        ${lista.length ? `<ul class="rcp-dzis-osoby">${lista.map(osoba).join('')}</ul>` : '<p class="slaby">Nikogo.</p>'}</section>`;
    const odbicia = d.odbicia.map(o => `<li><b>${esc(o.godzina)}</b> ${esc(o.nazwa)} — ${esc(o.rodzaj)} <span class="slaby">· ${esc(o.skad)}</span></li>`).join('');
    return `<div class="rcp-pasek"><b>${esc(String(S.dzis.dzien || '').split('-').reverse().join('.'))}</b>
        <button type="button" class="maly" data-akcja="odswiez">Odśwież</button>
        ${podglad() ? '' : `<button type="button" class="maly" data-akcja="tryb-czytnika" aria-pressed="${trybCzytnika()}">Tryb czytnika: ${trybCzytnika() ? 'włączony' : 'wyłączony'}</button>`}
        <a class="przycisk maly" href="terminal.html" target="_blank" rel="noopener">Otwórz terminal (czytnik)</a></div>
      ${trescPotwierdzenia()}
      ${jakDziala('dzis', `<p class="slaby"><b>Tryb czytnika</b> (włączony): przyłóż brelok do czytnika przy tym komputerze — odbicie zapisze się jak na terminalu
        (wejście albo wyjście), z Twoim nazwiskiem w dzienniku. Działa, gdy ten ekran jest otwarty i kursor nie stoi w polu tekstowym.
        Wyłącz go, jeśli wpisujesz tu liczby. Zamiast tego możesz otworzyć osobny terminal (konto ekranu).</p>
        <p class="slaby">Biuro, kierowcy i kadra pracują bez zmian (godziny biura ${esc(d.godzinyBiura)} — tylko odniesienie); pozostali według grafiku zmian.
        „Brakuje” — osoby z planem na dziś (albo bez zmian z brelokiem, w dzień roboczy), które jeszcze nie weszły.</p>`)}
      <div class="rcp-dzis">${grupa('W pracy', d.wPracy)}${grupa('Brakuje', d.brakuje, d.brakuje.length ? 'alarm' : '')}${grupa('Wyszli', d.wyszli)}
        ${d.pozniej.length ? grupa('Zaczynają później', d.pozniej) : ''}</div>
      <h3>Odbicia dziś · ${d.odbicia.length}</h3>
      ${odbicia ? `<ul class="rcp-odbicia rcp-dzis-odbicia">${odbicia}</ul>` : '<p class="pusto">Dziś nikt się jeszcze nie odbił.</p>'}`;
  }
  // ---- „Tryb czytnika” na ekranie Dziś (właściciel 2026-12-10: odbicia w otwartym Panelu zamiast osobnego konta ekranu w biurze).
  // Pamiętany w urządzeniu (klucz hala.panel.…); domyślnie włączony na komputerze (mysz), wyłączony na telefonie. Prezes — bez trybu.
  const KLUCZ_CZYTNIKA = 'hala.panel.rcp.trybCzytnika';
  function trybCzytnika() {
    if (podglad()) return false;
    try { const v = localStorage.getItem(KLUCZ_CZYTNIKA); if (v === '1' || v === '0') return v === '1'; } catch (e) { /* bez pamięci — domyślnie */ }
    return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  }
  function ustawTrybCzytnika(wlaczony) { try { localStorage.setItem(KLUCZ_CZYTNIKA, wlaczony ? '1' : '0'); } catch (e) { /* tylko na tę wizytę */ } }
  let potwierdzenie = null;            // ostatnie odbicie z czytnika: { ok, opis | tekst, kiedy }
  function trescPotwierdzenia() {
    if (!potwierdzenie || Date.now() - potwierdzenie.kiedy > 15000) return '';
    if (!potwierdzenie.ok) return `<div class="rcp-czytnik-wynik blad" role="status"><b>${esc(potwierdzenie.tekst)}</b></div>`;
    const o = potwierdzenie.opis;
    return `<div class="rcp-czytnik-wynik${o.powtorzone ? '' : ' ok'}" role="status"><b>${esc(o.nazwa)}</b> — ${esc(o.rodzaj)} <b>${esc(o.godzina)}</b>
      ${o.dodatkowo ? `<span class="slaby">${esc(o.dodatkowo)}</span>` : ''}</div>`;
  }
  const zagraj = rodzaj => { try { if (window.GKDzwieki) window.GKDzwieki.zagraj(rodzaj); } catch (e) { /* bez dźwięku też działa */ } };
  async function odbijZCzytnika(karta) {
    try {
      const w = await api('POST', 'odbicie-biuro', { karta });
      potwierdzenie = { ok: true, opis: W.rcpOdbicieOpis(w), kiedy: Date.now() };
      zagraj(w.spoznienie_min > 0 ? 'blad' : 'sukces');            // jak terminal: spóźnienie innym dźwiękiem
      await wczytaj();
    } catch (e) {
      potwierdzenie = { ok: false, tekst: tekstBledu(e), kiedy: Date.now() };
      zagraj('blad');
      rysujTresc();
    }
  }
  // Czytnik udaje klawiaturę (logika jak terminal.html: W.rcpCzytnikKrok). Odbicie tylko, gdy: ekran RCP → Dziś jest widoczny, tryb włączony,
  // kursor NIE stoi w polu tekstowym ani w oknie, karta przeglądarki na wierzchu.
  let czytnik = { bufor: '', ostatni: 0 }, czytnikCisza = null;
  const wPolu = a => !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !!a.closest('dialog[open]'));
  function czytnikAktywny() {
    return !!korzen && S.czesc === 'dzis' && trybCzytnika() && document.visibilityState !== 'hidden' && document.body.contains(korzen)
      && korzen.offsetParent !== null && !document.querySelector('dialog[open]') && !wPolu(document.activeElement);
  }
  document.addEventListener('keydown', ev => {
    // ev.repeat: przytrzymana cyfra daje szybką serię jak czytnik — to nie brelok (recenzja 10.12: seria „nieznanych” blokowała odbicia na 5 min).
    if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey || !czytnikAktywny()) { czytnik = { bufor: '', ostatni: 0 }; return; }
    const k = W.rcpCzytnikKrok(czytnik, ev.key, Date.now());
    czytnik = k.stan;
    clearTimeout(czytnikCisza);
    if (/^[0-9]$/.test(ev.key) || (ev.key === 'Enter' && k.odczyt)) ev.preventDefault();
    if (k.odczyt) { odbijZCzytnika(k.odczyt); return; }
    if (czytnik.bufor) czytnikCisza = setTimeout(() => { const o = W.rcpCzytnikKoniec(czytnik); czytnik = { bufor: '', ostatni: 0 }; if (o) odbijZCzytnika(o); }, W.RCP_CZYTNIK_CISZA_MS);
  });

  // RCP komplet (12.12): gotowe okresy (7 dni / ten miesiąc / poprzedni miesiąc) nad Dniami i Zestawieniem — zamknięcie miesiąca bez wpisywania dat.
  const okresy = () => `<div class="chipy rcp-okresy" role="group" aria-label="Okres">${W.rcpOkresy(hala.teraz()).map(o =>
    `<button type="button" class="chip" data-rcp-okres="${o.kod}" aria-pressed="${S.od === o.od && S.do === o.do}">${esc(o.nazwa)}</button>`).join('')}</div>`;
  const opcjeAkcji = () => ({ ja: hala.pracownik && hala.pracownik.id, podglad: podglad(), menedzer: menedzer() });
  // Dni bez uwag z bieżącej listy (okres, filtr, szukaj) — te, przy których i tak stoi zwykłe „Zatwierdź” (W.rcpDoZatwierdzeniaHurtem).
  const hurtem = () => W.rcpDoZatwierdzeniaHurtem(W.rcpWiersze(S.dni || [], { filtr: S.filtr, szukaj: S.szukaj }), opcjeAkcji());
  let zatwierdzamHurtem = false;
  async function zatwierdzHurtem() {
    const lista = hurtem();
    if (!lista.length || zatwierdzamHurtem) return;
    const osob = new Set(lista.map(w => w.pracownik)).size;
    if (!(await P.potwierdz(`Zatwierdzić ${lista.length} ${lista.length === 1 ? 'dzień' : 'dni'} bez uwag?`,
      `Okres ${dataPl(S.od)} – ${dataPl(S.do)}, osób: ${osob}. Dni z uwagami (np. brak wyjścia) i ze spóźnieniem zostają do osobnego sprawdzenia. Zatwierdzenie każdego dnia można wycofać.`, 'Zatwierdź'))) return;
    zatwierdzamHurtem = true;
    let ok = 0, zly = null, powod = '';
    try {
      // Po kolei, tym samym zapisem co pojedyncze „Zatwierdź” — serwer sprawdza każdy dzień osobno (uprawnienia, uwagi, „w pracy”).
      for (const w of lista) {
        try { await api('POST', 'zatwierdz', { pracownik: w.pracownik, dzien: w.dzien, swiadomie: false }); ok++; }
        catch (e) { zly = w; powod = tekstBledu(e); break; }
      }
    } finally { zatwierdzamHurtem = false; }
    const wynik = W.rcpWynikHurtu(lista.length, ok, zly, powod);
    P.komunikat(wynik.tekst, wynik.rodzaj);
    await wczytaj();
  }

  // ---- widok „Zestawienie”: jeden wiersz na osobę za okres (W.rcpPodsumowanie) — suma godzin, spóźnienia, co jeszcze nie zatwierdzone.
  function trescZestawienia() {
    const z = W.rcpPodsumowanie(S.dni || [], { szukaj: S.szukaj });
    const kom = (et, v, klasa) => `<td data-et="${et}"${v ? (klasa ? ` class="${klasa}"` : '') : ' class="zero"'}>${v ? esc(String(v)) : '—'}</td>`;
    const wiersz = (o, razem) => `<tr${razem ? ' class="rcp-razem"' : ''}>
        <td class="osoba">${razem ? `Razem · osób: ${o.osob}` : `<button type="button" class="rcp-osoba-link" data-osoba-dni="${esc(o.nazwa)}" title="Pokaż dni tej osoby">${esc(o.nazwa)}</button>`}</td>
        ${kom('dni pracy', o.dni)}${kom('nieobecności', o.nieobecnosci)}<td data-et="czas pracy" class="termin">${esc(o.czas)}</td>
        ${kom('spóźnienia', o.spoznien ? `${o.spoznien} × · ${o.spoznienieMin} min` : '', 'zle')}${kom('ponad 8 h', o.ponad)}${kom('niedziela/święto', o.wolne)}${kom('nocne', o.nocne)}
        ${kom('zatwierdzone', o.zatwierdzone)}${kom('do zatwierdzenia', o.doZatwierdzenia ? `${o.doZatwierdzenia}${o.zUwagami ? ` (z uwagami ${o.zUwagami})` : ''}` : '', o.zUwagami ? 'zle' : '')}${kom('brak odbić', o.brakOdbic, 'zle')}</tr>`;
    return `<div class="rcp-pasek">
        <label>Od<input type="date" data-pole="od" value="${esc(S.od)}"></label>
        <label>Do<input type="date" data-pole="do" value="${esc(S.do)}"></label>
        <label class="rcp-szukaj">Szukaj<input type="search" data-pole="szukaj" value="${esc(S.szukaj)}" placeholder="nazwisko"></label>
        <button type="button" class="maly" data-akcja="odswiez">Odśwież</button>
        ${menuPobierz('rcp-zestawienie')}
      </div>
      ${okresy()}
      <p class="slaby opis-widoku">Suma godzin każdej osoby w wybranym okresie. Do pliku dla płac trafiają tylko dni zatwierdzone — kolumna „Do zatwierdzenia” mówi, co jeszcze czeka.</p>
      ${S.dni === null ? '<p class="pusto">Wczytuję…</p>' : !z.osoby.length ? `<p class="pusto">${S.szukaj ? 'Nikogo o takim nazwisku w tym okresie.' : 'Brak odbić w tym okresie.'}</p>`
        : `<div class="tabela-przewijana rcp-zestawienie"><table class="tabela-osob tabela-wynikow bez-dzialu">
        <thead><tr><th>Osoba</th><th>Dni pracy</th><th>Nieobecności</th><th>Czas pracy</th><th>Spóźnienia</th><th>Ponad 8 h</th><th>Niedziela / święto</th><th>Nocne</th><th>Zatwierdzone</th><th>Do zatwierdzenia</th><th>Brak odbić</th></tr></thead>
        <tbody>${z.osoby.map(o => wiersz(o)).join('')}${wiersz(z.razem, true)}</tbody></table></div>`}`;
  }

  function trescDniLista() {
    const l = W.rcpLiczby(S.dni || []);
    const licznik = { do_zatwierdzenia: l.doZatwierdzenia, z_uwagami: l.zUwagami, spoznienia: l.spoznienia, zatwierdzone: l.zatwierdzone, nieobecnosci: l.nieobecnosci, wszystkie: l.razem };
    const wiersze = W.rcpWiersze(S.dni || [], { filtr: S.filtr, szukaj: S.szukaj });
    return `<div class="rcp-pasek">
        <label>Od<input type="date" data-pole="od" value="${esc(S.od)}"></label>
        <label>Do<input type="date" data-pole="do" value="${esc(S.do)}"></label>
        <label class="rcp-szukaj">Szukaj<input type="search" data-pole="szukaj" value="${esc(S.szukaj)}" placeholder="nazwisko"></label>
        <button type="button" class="maly" data-akcja="odswiez">Odśwież</button>
        ${menuPobierz()}
      </div>
      ${okresy()}
      <div class="chipy karta-chipy" role="group" aria-label="Filtr dni">${W.RCP_FILTRY.map(([k, nazwa]) =>
        `<button type="button" class="chip${(k === 'z_uwagami' || k === 'spoznienia') && licznik[k] ? ' spoznione' : ''}" data-filtr="${k}" aria-pressed="${S.filtr === k}">${esc(nazwa)}${licznik[k] ? ` · ${licznik[k]}` : ''}</button>`).join('')}</div>
      ${hurtem().length > 1 ? `<div class="rcp-hurtem"><button type="button" class="glowny maly" data-akcja="zatwierdz-hurtem">Zatwierdź dni bez uwag · ${hurtem().length}</button>
        <span class="slaby">Tylko dni z tej listy bez uwag i bez spóźnienia. Pozostałe zatwierdzasz osobno.</span></div>` : ''}
      <div class="lista">${wiersze.map(wierszDnia).join('') || `<p class="pusto${S.dni && S.filtr === 'do_zatwierdzenia' && !l.razem ? '' : ''}">${S.dni === null ? 'Wczytuję…' : (l.razem ? 'Nic w tym filtrze.' : 'Brak odbić w tym okresie.')}</p>`}</div>`;
  }

  /* Właściciel 2026-12-10 (decyzja 4): lista dni do Excela i PDF — dokładnie to, co widać (okres, filtr, szukaj). Od 11.12 także Prezes
     (właściciel: „Tak, Prezes pobiera RCP”). „Plik dla płac” zostaje osobną częścią. */
  function menuPobierz(co) {
    if (!window.GKPliki || !window.PanelPliki) return '';
    return window.GKPliki.menu({ grupy: [{ co: co || 'rcp-dni', formaty: ['xlsx', 'pdf'] }], otwarte: S.pobierzOtwarte, klasa: 'rcp-pobierz' });
  }
  async function pobierzDni(w) {
    if (S.czesc === 'zestawienie') {           // RCP komplet (12.12): zestawienie okresu — dokładnie to, co widać (okres, szukaj)
      const dokZ = window.PanelPliki.dokumentRcpZestawienia(W.rcpPodsumowanie(S.dni || [], { szukaj: S.szukaj }), { od: S.od, do: S.do, szukaj: S.szukaj });
      try { const r = await window.GKPliki.zapisz(w.format, dokZ, `gk-rcp-zestawienie-${S.od}-${S.do}`); if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok'); }
      catch (e) { P.komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
      return;
    }
    const widoczne = W.rcpWiersze(S.dni || [], { filtr: S.filtr, szukaj: S.szukaj });
    const filtr = (W.RCP_FILTRY.find(([k]) => k === S.filtr) || [])[1] || '';
    const dok = window.PanelPliki.dokumentRcpDni(S.dni || [], widoczne, { od: S.od, do: S.do, filtr, szukaj: S.szukaj });
    try { const r = await window.GKPliki.zapisz(w.format, dok, `gk-rcp-dni-${S.od}-${S.do}`); if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok'); }
    catch (e) { P.komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
  }

  // ---- osoby RCP. 10.12 (właściciel: „jedyną osobą, której nie ma być w RCP, jest Prezes”): lista z serwera (GET karty → `osoby`) —
  // wszystkie aktywne konta GK oprócz Prezesa i ekranów, także kierowcy, biuro i Szef Sprzedaży, których /slowniki (lista dla telefonów
  // hali) celowo nie zawiera. Zanim przyjdzie (albo starszy hub) — /slowniki bez ekranu i Prezesa.
  const osobyRcp = () => (S.osoby ? S.osoby.slice()
    : (hala.pracownicy || []).filter(p => p.aktywny !== false && !(p.role || []).some(r => r === 'ekran' || r === 'prezes')));
  const bezZmian = p => !!(p && p.bez_zmian);
  const linieSlownika = () => Object.entries((hala.slowniki && hala.slowniki.linie) || {}).map(([k, v]) => [k, (v && v.nazwa) || k]);
  const nazwaLinii = kod => (linieSlownika().find(([k]) => k === kod) || [kod, kod])[1];

  function podgladListy() {
    const l = S.lista;
    if (!l || !l.podglad) return '';
    const p = l.podglad;
    return `<div class="rcp-podglad" aria-live="polite">
      <p><b>${p.ok}</b> kont do założenia${p.bledy ? `, <b class="blad-tekst">${p.bledy}</b> do poprawy` : ''}. Nic nie jest jeszcze zapisane — konta powstaną dopiero po zatwierdzeniu, wszystkie naraz.</p>
      <ul class="rcp-odbicia">${p.wiersze.map(w => `<li>${w.blad ? P.ik('ostrzezenie', 14) : P.ik('haczyk', 14)} ${esc(w.nazwa || '(brak nazwy)')}
        <span class="slaby">· ${esc(w.linie.map(nazwaLinii).join(', ') || 'bez linii')} · ${w.karta ? 'brelok ' + esc(w.karta) : 'bez breloka'}</span>
        ${w.blad ? `<span class="blad-tekst"> — wiersz ${w.nr}: ${esc(w.blad)}</span>` : ''}</li>`).join('')}</ul>
      ${p.bledy ? '<p class="slaby">Popraw wskazane wiersze w polu powyżej i sprawdź jeszcze raz.</p>'
                : `<button type="button" class="glowny" data-akcja="lista-zapisz">Załóż ${p.ok} ${p.ok === 1 ? 'konto' : 'kont'}</button>`}</div>`;
  }

  function trescImportu() {
    const linie = linieSlownika();
    return `<h3>Pracownicy produkcji</h3>
      <p class="slaby opis-widoku">Każdy pracownik ma konto GK. Wklej listę — powstaną konta z funkcją „Pracownik produkcji” (bez dostępu do aplikacji: tylko terminal RCP,
        własne dane i wnioski urlopowe) i przypisane breloki. Na terminalu osoba odbija się brelokiem. Linia decyduje, którego Lidera lub Mistrza osoba jest „do sprawdzenia”.</p>
      <details class="rcp-lista"${S.listaOtwarta ? ' open' : ''}><summary>Wklej listę pracowników</summary>
        <form class="rcp-lista-formularz" autocomplete="off">
          <label>Jedna osoba w wierszu: <span class="slaby">Imię Nazwisko; linia; brelok (średnik, tabulator albo przecinek; brelok można pominąć)</span>
            <textarea name="lista" rows="6" placeholder="Jan Kowalski; ${esc((linie[0] || ['', 'Linia 1'])[1])}; 6450974">${esc((S.lista && S.lista.tekst) || '')}</textarea></label>
          <button type="submit" class="maly">Sprawdź listę</button>
          <p class="blad" role="alert" hidden></p>
        </form>
        ${podgladListy()}
      </details>`;
  }

  // ---- widok „Wnioski urlopowe” (D97): wnioski z terminala; zatwierdza kierownik zakładu i Menedżer, zatwierdzony wpisuje się do Urlopów
  const dataPl = iso => String(iso || '').split('-').reverse().join('.');
  const liczbaOczekujacych = () => (S.wnioski || []).filter(w => w.status === 'oczekuje').length;
  function wierszWniosku(w) {
    const stan = w.status === 'oczekuje' ? znacznik('Czeka na decyzję', 'uwaga')
      : w.status === 'zatwierdzony' ? znacznik('Zatwierdzony', 'ok') : znacznik('Odrzucony', 'blad');
    const decyzja = w.decyzja ? `<span class="slaby">· ${esc(w.decyzja.kto)}${w.decyzja.powod ? ': ' + esc(w.decyzja.powod) : ''}</span>` : '';
    return `<article class="zlecenie${w.status === 'oczekuje' ? '' : ' wyslane'}" data-wniosek="${esc(String(w.id))}">
      <div class="opis"><div class="tytul"><b>${esc(w.nazwa)}</b> ${stan}</div>
        <div class="szczegoly"><span>${esc(dataPl(w.od))} – ${esc(dataPl(w.do))}</span><span>· ${esc(w.rodzaj_nazwa)}</span>${w.notatka ? `<span>· ${esc(w.notatka)}</span>` : ''}${decyzja}</div></div>
      ${w.status === 'oczekuje' ? `<div class="akcje"><button type="button" class="maly glowny" data-akcja="wniosek-zatwierdz">Zatwierdź</button>
        <button type="button" class="maly" data-akcja="wniosek-odrzuc">Odrzuć</button></div>` : ''}</article>`;
  }
  function trescWnioskow() {
    const w = S.wnioski;
    if (w === null) return '<p class="pusto">Wczytuję…</p>';
    const czekaja = w.filter(x => x.status === 'oczekuje'), reszta = w.filter(x => x.status !== 'oczekuje').slice(0, 30);
    return `<p class="slaby opis-widoku">Pracownik składa wniosek na terminalu (po przyłożeniu breloka). Zatwierdzony wniosek wpisuje się do urlopów (${P.sciezka('Ustawienia → Urlopy')})
        i działa dokładnie jak urlop wpisany ręcznie; pracownik widzi decyzję na terminalu w „Sprawdź dane”.</p>
      <h3>Czekają na decyzję · ${czekaja.length}</h3>
      <div class="lista">${czekaja.map(wierszWniosku).join('') || '<p class="pusto">Brak wniosków do rozpatrzenia.</p>'}</div>
      ${reszta.length ? `<h3>Ostatnie decyzje</h3><div class="lista">${reszta.map(wierszWniosku).join('')}</div>` : ''}
      ${trescPul()}`;
  }

  // Pula dni urlopu na rok (dni robocze): terminal pokazuje pracownikowi „zostało X dni”. Bez ustawionej puli terminal niczego nie pokazuje.
  function trescPul() {
    const p = S.pule;
    if (!p) return '';
    return `<h3>Pula urlopu na ${esc(String(p.rok))}</h3>
      <p class="slaby">Ile dni urlopu przysługuje osobie w roku. Wykorzystane liczymy z wpisów w Urlopach (dni robocze, bez świąt).</p>
      <div class="lista">${p.osoby.map(o => `<form class="zlecenie rcp-pula-formularz" data-pracownik="${esc(o.id)}" autocomplete="off">
        <div class="opis"><div class="tytul"><b>${esc(o.nazwa)}</b></div>
          <div class="szczegoly"><span>${o.pula === null ? 'pula nie ustawiona' : `wykorzystano ${o.wykorzystano}, zostało ${o.zostalo}`}</span></div></div>
        <div class="akcje"><label>Dni<input name="dni" type="number" min="0" max="60" step="1" required value="${o.pula === null ? '' : esc(String(o.pula))}"></label>
          <input type="hidden" name="rok" value="${esc(String(p.rok))}"><button type="submit" class="maly">Zapisz</button></div></form>`).join('')
        || '<p class="pusto">Brak osób w RCP.</p>'}</div>`;
  }

  // ---- widok „Karty”
  function trescKart() {
    const karty = S.karty || [];
    const maja = new Set(karty.map(k => k.pracownik));
    const osoby = osobyRcp();
    const bez = osoby.filter(p => !maja.has(p.id));
    return `<p class="slaby opis-widoku">Brelok przypisujesz osobie raz: kliknij pole „Numer karty” i przyłóż brelok do czytnika
        (czytnik sam wpisze numer i zatwierdzi). Jedna osoba ma jeden aktywny brelok; nowy zastępuje stary.</p>
      <form class="rcp-karta-formularz" autocomplete="off">
        <label>Osoba<select name="pracownik" required><option value="">— wybierz —</option>${(bez.length ? bez : osoby).map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('')}</select></label>
        <label>Numer karty<input name="karta" inputmode="numeric" required placeholder="przyłóż brelok do czytnika"></label>
        <button type="submit" class="glowny">Przypisz brelok</button>
        <p class="blad" role="alert" hidden></p>
      </form>
      <h3>Przypisane breloki · ${karty.length}</h3>
      <div class="lista">${karty.map(k => `<article class="zlecenie" data-pracownik="${esc(k.pracownik)}">
          <div class="opis"><div class="tytul"><b>${esc(k.nazwa || k.pracownik)}</b></div><div class="szczegoly"><span>numer: ${esc(k.numer)}</span></div></div>
          <div class="akcje"><button type="button" class="maly" data-akcja="odepnij">Odepnij</button></div></article>`).join('')
        || `<p class="pusto">${S.karty === null ? 'Wczytuję…' : 'Żaden brelok nie jest jeszcze przypisany.'}</p>`}</div>
      ${bez.length ? `<h3>Bez breloka · ${bez.length}</h3><p class="slaby">${bez.map(p => esc(p.nazwa)).join(', ')}</p>` : ''}
      ${trescNieznanych()}
      ${trescImportu()}`;
  }

  // Nieznane breloki z terminali (ostatnie 30 dni; zapisujemy tylko 4 ostatnie cyfry). Żeby przypisać — przyłóż brelok do czytnika w formularzu wyżej.
  function trescNieznanych() {
    const n = S.nieznane;
    if (n === null) return '';
    return `<h3>Nieznane breloki · ostatnie 30 dni · ${n.length}</h3>
      <p class="slaby">Ktoś przyłożył brelok, którego nie ma w systemie. Pokazujemy tylko 4 ostatnie cyfry. Żeby go przypisać, wybierz osobę, kliknij „Numer karty” i przyłóż ten brelok do czytnika.</p>
      <div class="lista">${n.map(x => `<article class="zlecenie"><div class="opis"><div class="tytul"><b>…${esc(x.koncowka)}</b> ${znacznik(x.ile + '×', 'uwaga')}</div>
        <div class="szczegoly"><span>ostatnio ${esc(new Date(x.ostatnio).toLocaleString('pl-PL'))}</span><span>· terminal: ${esc(x.urzadzenie || '—')}</span></div></div></article>`).join('')
        || '<p class="pusto">Żaden nieznany brelok nie był przykładany.</p>'}</div>`;
  }

  // „Jak to działa” (wzór K-P14): zwinięte objaśnienie pod jednym zdaniem; stan rozwinięcia w S.jakOtwarte (rysujTresc podmienia HTML).
  const jakDziala = (klucz, tresc) => `<details class="wiecej-opcji jak-dziala" data-jak="${klucz}"${S.jakOtwarte.has(klucz) ? ' open' : ''}><summary>Jak to działa</summary>${tresc}</details>`;

  // ---- widok „Grafik” (prosty plan zmian: osoba × dzień; plan wolno zmieniać, odbicia nie)
  // czytelność 2 — RCP: na komputerze siatka osoba × 7 dni z listami wyboru; na telefonie (≤ 820 px, CSS) jeden dzień ze strzałkami
  // i przyciskami-segmentami. Oba widoki zapisują tak samo (POST grafik {pracownik, dni: [dzień], zmiana}).
  function trescGrafiku() {
    const g = S.grafik;
    if (!g) return '<p class="pusto">Wczytuję…</p>';
    const dni = [0, 1, 2, 3, 4, 5, 6].map(i => dodajDni(S.tydzien, i));
    const plan = new Map((g.wpisy || []).map(w => [`${w.pracownik}|${w.dzien}`, w.zmiana]));
    const zmiany = Object.entries(g.zmiany || {});
    const maja = new Set((S.karty || []).map(k => k.pracownik));
    // Wiersze: osoby z brelokiem (to oni odbijają się na terminalu) + każdy, kto ma plan w tym tygodniu.
    const osoby = osobyRcp().filter(p => maja.has(p.id) || dni.some(d => plan.has(`${p.id}|${d}`)))
      .sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    const planoweDnia = d => (Hala.zmianyPlanowe ? Hala.zmianyPlanowe(d, g.plan_zmian, g.zmiany) : null);
    // D95: zmiany, których plan zakładu tego dnia nie przewiduje, są wyszarzone (wybór nadal możliwy — plan niczego nie blokuje).
    const komorka = (p, d) => {
      const planowe = planoweDnia(d);
      return `<td><select data-grafik data-pracownik="${esc(p.id)}" data-dzien="${d}" aria-label="${esc(p.nazwa)} ${d}">
        <option value="">—</option>${zmiany.map(([k, z]) => {
          const poza = planowe && !planowe.includes(k);
          return `<option value="${esc(k)}" title="${esc(z.od)}–${esc(z.do)}${poza ? ' — poza planem zakładu' : ''}"${poza ? ' class="poza-planem"' : ''}${plan.get(p.id + '|' + d) === k ? ' selected' : ''}>${esc(k)}</option>`;
        }).join('')}</select></td>`;
    };
    const startyZmian = zmiany.map(([k, z]) => `${esc(k)} o ${esc(String(z.od).replace(/^0/, ''))}`).join(', ');
    const godziny = g.godziny || {};
    const nazwaOsoby = p => `${esc(p.nazwa)}${godziny[p.id] ? `<br><span class="slaby">${esc(W.rcpGodzinyOpis(godziny[p.id]))}</span>` : ''}`;
    const PUSTO = 'Brak osób z brelokiem — przypisz je w części „Breloki”.';
    // 10.12 (właściciel): biuro, kierowcy i kadra nie dostają zmian — w wierszu tylko ich odniesienie (godziny biura albo własne godziny).
    const biuro = g.godziny_biura || { od: '08:00', do: '16:00' };
    const bezZmianOpis = p => `Bez zmian · ${esc(W.rcpGodzinyOpis(godziny[p.id] || biuro))}`;
    return `<div class="rcp-pasek">
        <button type="button" class="maly" data-akcja="tydzien-wstecz">${P.ik('strzalka-lewo', 14)}Poprzedni</button>
        <b>${esc(S.tydzien.split('-').reverse().join('.'))} – ${esc(dni[6].split('-').reverse().join('.'))}</b>
        <button type="button" class="maly" data-akcja="tydzien-dalej">Następny${P.ik('strzalka-prawo', 14)}</button>
        <button type="button" class="maly" data-akcja="kopiuj-tydzien">Kopiuj ten tydzień na następny</button>
      </div>
      <p class="slaby opis-widoku">Zmiany zaczynają się: ${startyZmian}; wybór zapisuje się od razu.</p>
      ${jakDziala('grafik', `<p class="slaby">Odbicie po starcie zmiany to spóźnienie. Bez planu zmianę podpowiada godzina wejścia.</p>
        <p class="slaby">Tu są osoby z brelokiem (przypisujesz je w części „Breloki”) i każdy, kto ma plan w tym tygodniu. Zmiana wyszarzona
          nie pracuje tego dnia według planu zakładu — wybrać ją można.</p>`)}
      <div class="rcp-siatka-pudlo"><table class="rcp-siatka"><thead><tr><th>Osoba</th>${dni.map((d, i) => `<th>${DNI_TYG[i]} ${esc(d.slice(8))}.${esc(d.slice(5, 7))}</th>`).join('')}</tr></thead>
        <tbody>${osoby.map(p => `<tr><th scope="row">${nazwaOsoby(p)}</th>${bezZmian(p) ? `<td colspan="7" class="slaby rcp-bez-zmian">${bezZmianOpis(p)}</td>` : dni.map(d => komorka(p, d)).join('')}</tr>`).join('')
          || `<tr><td colspan="8" class="pusto">${PUSTO}</td></tr>`}</tbody></table></div>
      ${grafikJednegoDnia(osoby, plan, g, nazwaOsoby, planoweDnia, PUSTO, bezZmianOpis)}
      ${trescGodzinBiura(biuro)}
      ${trescGodzin(godziny)}`;
  }

  // czytelność 2 — RCP: telefon — jeden dzień. Strzałki chodzą po dniach, na krańcach tygodnia przechodzą na sąsiedni (wczytanie grafiku).
  function grafikJednegoDnia(osoby, plan, g, nazwaOsoby, planoweDnia, pusto, bezZmianOpis) {
    const dzis = W.dzienZakladu(hala.teraz());
    const dzien = W.rcpDzienGrafiku(S.tydzien, S.dzienGrafiku, dzis);
    const n = W.rcpNaglowekDnia(dzien, dzis);
    const planowe = planoweDnia(dzien);
    const wiersz = p => {
      if (bezZmian(p)) return `<div class="rcp-osoba-dnia"><div class="rcp-osoba-nazwa">${nazwaOsoby(p)}</div><p class="slaby rcp-bez-zmian">${bezZmianOpis(p)}</p></div>`;
      const segmenty = W.rcpSegmenty(g.zmiany, plan.get(p.id + '|' + dzien), planowe);
      return `<div class="rcp-osoba-dnia"><div class="rcp-osoba-nazwa">${nazwaOsoby(p)}</div>
        <div class="rcp-segmenty" role="group" aria-label="${esc(p.nazwa)} — ${esc(n.tytul)}">${segmenty.map(s =>
          `<button type="button" data-grafik-segment data-pole="${esc(`seg|${p.id}|${s.wartosc}`)}" data-pracownik="${esc(p.id)}" data-dzien="${esc(dzien)}" data-zmiana="${esc(s.wartosc)}"
            aria-pressed="${s.wybrany}" title="${esc(s.tytul)}"${s.poza ? ' class="poza-planem"' : ''}>${esc(s.napis)}</button>`).join('')}</div></div>`;
    };
    return `<div class="rcp-dzien-widok">
        <div class="rcp-dzien-nawigacja">
          <button type="button" class="maly" data-akcja="dzien-wstecz" data-pole="dzien-wstecz" aria-label="Poprzedni dzień">${P.ik('strzalka-lewo', 20)}</button>
          <b aria-live="polite">${esc(n.tytul)}${n.dzis ? ' <span class="znacznik neutral">dziś</span>' : ''}</b>
          <button type="button" class="maly" data-akcja="dzien-dalej" data-pole="dzien-dalej" aria-label="Następny dzień">${P.ik('strzalka-prawo', 20)}</button>
        </div>
        <div class="rcp-dzien-osoby">${osoby.map(wiersz).join('') || `<p class="pusto">${pusto}</p>`}</div>
      </div>`;
  }

  // 10.12 (właściciel): „Godziny biura” — odniesienie (nie spóźnienie) dla osób bez zmian: biuro, kierowcy, kadra. Zmienia tylko Menedżer.
  function trescGodzinBiura(b) {
    const opis = esc(W.rcpGodzinyOpis(b));
    return `<h3>Godziny biura · ${opis}</h3>
      <p class="slaby">Biuro, kierowcy i kadra pracują bez zmian: liczymy wejście, wyjście i sumę godzin. Wejście po początku albo wyjście
        przed końcem tych godzin widać na szaro — to informacja, nie spóźnienie.</p>
      ${menedzer() ? `<form class="rcp-godziny-biura-formularz" autocomplete="off">
        <label>Od<input name="od" type="time" required value="${esc(b.od)}"></label>
        <label>Do<input name="do" type="time" required value="${esc(b.do)}"></label>
        <button type="submit" class="maly">Zapisz godziny biura</button>
        <p class="blad" role="alert" hidden></p>
      </form>` : ''}`;
  }

  // Własne godziny pracy (właściciel 2026-11-30): osoba, która zaczyna i kończy inaczej niż zmiana (np. 7:00–15:00 przy zmianie I 6:00–14:00).
  function trescGodzin(godziny) {
    const osoby = osobyRcp().sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    const maja = W.rcpGodzinyLista(godziny, osoby);
    return `<h3>Własne godziny pracy · ${maja.length}</h3>
      <p class="slaby">Dla osoby, która pracuje w innych godzinach niż zmiana, np. 7:00–15:00.</p>
      ${jakDziala('godziny', `<p class="slaby">Spóźnienie, „brak wejścia” i „brak wyjścia” liczą się od jej godzin w dni, gdy jest na tej zmianie
        albo nie ma planu. Gdy wyjątkowo pracuje na innej zmianie, wpisz ją w grafiku. W dni ze zmienionymi godzinami zakładu (plan zmian)
        liczą się godziny zakładu.</p>
        <p class="slaby">Zmiana przelicza też niezatwierdzone dni wstecz; zatwierdzonych nie rusza.</p>`)}
      <form class="rcp-godziny-formularz" autocomplete="off">
        <label>Osoba<select name="pracownik" required><option value="">— wybierz —</option>${osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('')}</select></label>
        <label>Od<input name="od" type="time" required></label>
        <label>Do<input name="do" type="time" required></label>
        <button type="submit" class="glowny maly">Zapisz godziny</button>
        <p class="blad" role="alert" hidden></p>
      </form>
      <div class="lista">${maja.map(o => `<article class="zlecenie" data-pracownik="${esc(o.id)}">
          <div class="opis"><div class="tytul"><b>${esc(o.nazwa)}</b></div><div class="szczegoly"><span>${esc(o.opis)}</span></div></div>
          <div class="akcje"><button type="button" class="maly" data-akcja="godziny-usun">Wróć do godzin zmian</button></div></article>`).join('')
        || '<p class="pusto">Wszyscy pracują w godzinach zmian.</p>'}</div>`;
  }

  // ---- widok „Plik dla płac”
  function trescEksportu() {
    // P20 (audyt 10.12): bez notatki o tymczasowym układzie kolumn (zostaje w dokumentach: wzór z IMAG/Wapro czeka na właściciela).
    return `<p class="slaby opis-widoku">Plik zawiera tylko zatwierdzone dni (płace nie dostają niesprawdzonych godzin).</p>
      <form class="rcp-eksport" autocomplete="off">
        <label>Od<input type="date" name="od" value="${esc(S.od)}" required></label>
        <label>Do<input type="date" name="do" value="${esc(S.do)}" required></label>
        <label>Format<select name="format"><option value="csv"${S.eksport.format === 'csv' ? ' selected' : ''}>CSV (Excel, średnik)</option><option value="txt"${S.eksport.format === 'txt' ? ' selected' : ''}>TXT (tabulator)</option></select></label>
        <label class="rcp-wybor"><input type="checkbox" name="wszystkie"${S.eksport.wszystkie ? ' checked' : ''}> Także niezatwierdzone (tylko podgląd roboczy)</label>
        <button type="submit" class="glowny">Pobierz plik</button>
        <p class="blad" role="alert" hidden></p>
      </form>`;
  }

  // ---- szkielet i rysowanie
  const CZESCI_PELNE = [['dzis', 'Dziś'], ['dni', 'Dni'], ['zestawienie', 'Zestawienie'], ['grafik', 'Grafik'], ['karty', 'Breloki'], ['wnioski', 'Wnioski urlopowe'], ['eksport', 'Plik dla płac']];
  const czesci = () => (podglad() ? CZESCI_PELNE.filter(([k]) => k === 'dzis' || k === 'dni' || k === 'zestawienie' || k === 'eksport') : CZESCI_PELNE);

  function rysujTresc() {
    if (!korzen) return;
    const t = korzen.querySelector('.rcp-tresc');
    const aktywny = document.activeElement;
    const zapamietaj = aktywny && t.contains(aktywny) && aktywny.dataset ? aktywny.dataset.pole : null;
    const html = S.blad ? `<p class="blad" role="alert">${esc(S.blad)}</p>${S.czesc === 'dni' ? trescDni() : ''}`
      : (S.czesc === 'dzis' ? trescDzis() : S.czesc === 'dni' ? trescDni() : S.czesc === 'zestawienie' ? trescZestawienia() : S.czesc === 'grafik' ? trescGrafiku() : S.czesc === 'karty' ? trescKart() : S.czesc === 'wnioski' ? trescWnioskow() : trescEksportu());
    if (t.innerHTML !== html) {
      t.innerHTML = html;
      if (zapamietaj) { const el = t.querySelector(`[data-pole="${zapamietaj}"]`); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') el.setSelectionRange(el.value.length, el.value.length); } }
    }
    for (const b of korzen.querySelectorAll('[data-rcp-czesc]')) {
      b.setAttribute('aria-pressed', String(b.dataset.rcpCzesc === S.czesc));
      if (b.dataset.rcpCzesc === 'wnioski') b.textContent = liczbaOczekujacych() ? `Wnioski urlopowe · ${liczbaOczekujacych()}` : 'Wnioski urlopowe';
    }
  }

  async function wykonaj(wywolanie, sukces) {
    try { await wywolanie(); if (sukces) P.komunikat(sukces, 'ok'); await wczytaj(); }
    catch (e) { P.komunikat(tekstBledu(e), 'blad'); }
  }

  function zbudujSzkielet(el) {
    el.innerHTML = `<section class="rcp" aria-labelledby="t-rcp">
      <h2 id="t-rcp">RCP — godziny pracy</h2>
      ${/* P27 (audyt 10.12): części RCP to zakładki z podkreśleniem jak w Zadaniach (K-P3) — owalne pigułki zostają dla filtrów stanu dni. */ ''}
      <div class="tryb-zlecen rcp-zakladki" role="group" aria-label="Część RCP"${czesci().length < 2 ? ' hidden' : ''}>${czesci().map(([k, n]) => `<button type="button" class="zakladka-trybu" data-rcp-czesc="${k}" aria-pressed="${k === S.czesc}">${esc(n)}</button>`).join('')}</div>
      ${podglad() ? '<p class="slaby opis-widoku">Tylko podgląd i pobieranie plików: godziny pracy, spóźnienia i braki odbić. Dni zatwierdza i poprawia Kierownik zakładu, a dni kadry — Menedżer.</p>' : ''}
      <div class="rcp-tresc"></div></section>`;
    korzen = el.querySelector('.rcp');
    korzen.dataset.podglad = String(podglad());

    if (window.GKPliki) window.GKPliki.podepnij(korzen, pobierzDni);
    // Menu „Pobierz” zostaje otwarte po przerysowaniu listy (wczytanie, filtr) — inaczej zamykałoby się pod palcem.
    korzen.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('rcp-pobierz')) S.pobierzOtwarte = ev.target.open; }, true);
    korzen.addEventListener('click', async ev => {
      const cz = ev.target.closest('[data-rcp-czesc]');
      if (cz) { S.czesc = cz.dataset.rcpCzesc; S.blad = ''; rysujTresc(); if (S.czesc !== 'eksport') { if (S.czesc === 'grafik') S.grafik = null; wczytaj(); } return; }
      const f = ev.target.closest('[data-filtr]');
      if (f) { S.filtr = f.dataset.filtr; rysujTresc(); return; }
      const ok = ev.target.closest('[data-rcp-okres]');
      if (ok) { const o = W.rcpOkresy(hala.teraz()).find(x => x.kod === ok.dataset.rcpOkres); if (o) { S.od = o.od; S.do = o.do; rysujTresc(); await wczytaj(); } return; }
      // Zestawienie → klik w osobę: jej dni w tym samym okresie (wszystkie stany), żeby od razu poprawić albo zatwierdzić.
      const os = ev.target.closest('[data-osoba-dni]');
      if (os) { S.szukaj = os.dataset.osobaDni; S.filtr = 'wszystkie'; S.czesc = 'dni'; rysujTresc(); await wczytaj(); return; }
      // czytelność 2 — RCP: segment „— I II III” w widoku jednego dnia — ten sam zapis co lista wyboru w siatce (zdarzenie `change` niżej).
      const seg = ev.target.closest('[data-grafik-segment]');
      if (seg) {
        if (seg.getAttribute('aria-pressed') === 'true') return;
        for (const x of seg.parentElement.querySelectorAll('[data-grafik-segment]')) x.setAttribute('aria-pressed', String(x === seg));   // od razu widać wybór
        const { pracownik, dzien, zmiana } = seg.dataset;
        wykonaj(() => api('POST', 'grafik', { pracownik, dni: [dzien], zmiana: zmiana || null }), '');
        return;
      }
      const b = ev.target.closest('[data-akcja]');
      if (!b) return;
      const wiersz = b.closest('[data-pracownik]');
      const pracownik = wiersz && wiersz.dataset.pracownik, dzien = wiersz && wiersz.dataset.dzien;
      switch (b.dataset.akcja) {
        case 'odswiez': await wczytaj(); break;
        case 'zatwierdz-hurtem': await zatwierdzHurtem(); break;
        case 'tryb-czytnika': ustawTrybCzytnika(!trybCzytnika()); b.blur(); rysujTresc(); break;
        case 'tydzien-wstecz': S.tydzien = dodajDni(S.tydzien, -7); S.grafik = null; rysujTresc(); await wczytaj(); break;
        case 'tydzien-dalej': S.tydzien = dodajDni(S.tydzien, 7); S.grafik = null; rysujTresc(); await wczytaj(); break;
        case 'dzien-wstecz': case 'dzien-dalej': {
          const teraz = W.rcpDzienGrafiku(S.tydzien, S.dzienGrafiku, W.dzienZakladu(hala.teraz()));
          const n = W.rcpSasiedniDzienGrafiku(teraz, b.dataset.akcja === 'dzien-dalej' ? 1 : -1);
          S.dzienGrafiku = n.dzien;
          if (n.zmianaTygodnia) { S.tydzien = n.tydzien; S.grafik = null; rysujTresc(); await wczytaj(); } else rysujTresc();
          break;
        }
        case 'kopiuj-tydzien':
          if (await P.potwierdz('Skopiować plan?', 'Plan tego tygodnia zastąpi plan następnego (dla osób, które mają wpisy w tym tygodniu).', 'Kopiuj'))
            await wykonaj(() => api('POST', 'grafik', { kopiuj_tydzien_od: S.tydzien }), 'Plan skopiowany na następny tydzień');
          break;
        case 'popraw': { const k = wiersz.dataset.klucz; if (S.otwarte.has(k)) S.otwarte.delete(k); else S.otwarte.add(k); rysujTresc(); break; }
        case 'zatwierdz': {
          const wd = (S.dni || []).find(d => d.pracownik === pracownik && d.dzien === dzien);
          const uwagi = wd && wd.anomalie.length;
          if (uwagi && !(await P.potwierdz('Zatwierdzić dzień z uwagami?', wd.anomalie.map(W.rcpUwaga).join(', ') + '. Zatwierdź tylko, jeśli to się zgadza.', 'Zatwierdź'))) break;
          await wykonaj(() => api('POST', 'zatwierdz', { pracownik, dzien, swiadomie: !!uwagi }), 'Dzień zatwierdzony');
          break;
        }
        case 'wycofaj': {
          const powod = await P.zapytajTekst({ tytul: 'Wycofać zatwierdzenie?', etykieta: 'Dlaczego? (zostanie zapisane)', wymagany: true, przycisk: 'Wycofaj' });
          if (powod) await wykonaj(() => api('POST', 'wycofaj', { pracownik, dzien, powod }), 'Zatwierdzenie wycofane');
          break;
        }
        case 'anuluj': {
          const powod = await P.zapytajTekst({ tytul: 'Anulować odbicie?', etykieta: 'Dlaczego? (odbicie zostaje w dzienniku, ale nie liczy się do godzin)', wymagany: true, przycisk: 'Anuluj odbicie', wstecz: 'Nie' });
          if (powod) await wykonaj(() => api('POST', 'anuluj', { odbicie: b.dataset.odbicie, powod }), 'Odbicie anulowane');
          break;
        }
        case 'lista-zapisz': {
          try {
            const w = await api('POST', 'import', { lista: S.lista.tekst, zapisz: true });
            P.komunikat(`Założono konta: ${w.dodano}`, 'ok'); S.lista = null; await wczytaj();
          } catch (e) { P.komunikat(tekstBledu(e), 'blad'); }
          break;
        }
        case 'wniosek-zatwierdz': case 'wniosek-odrzuc': {
          const id = b.closest('[data-wniosek]').dataset.wniosek, zatwierdz = b.dataset.akcja === 'wniosek-zatwierdz';
          const w = (S.wnioski || []).find(x => String(x.id) === id);
          if (zatwierdz) {
            if (await P.potwierdz('Zatwierdzić wniosek?', `${w ? w.nazwa + ': ' + dataPl(w.od) + ' – ' + dataPl(w.do) : ''}. Urlop wpisze się do urlopów (Ustawienia → Urlopy).`, 'Zatwierdź'))
              await wykonaj(() => api('POST', 'wniosek/decyzja', { id, decyzja: 'zatwierdz' }), 'Wniosek zatwierdzony, urlop wpisany');
          } else {
            const powod = await P.zapytajTekst({ tytul: 'Odrzucić wniosek?', etykieta: 'Powód (zobaczy go pracownik)', wymagany: true, przycisk: 'Odrzuć', wstecz: 'Nie' });
            if (powod) await wykonaj(() => api('POST', 'wniosek/decyzja', { id, decyzja: 'odrzuc', powod }), 'Wniosek odrzucony');
          }
          break;
        }
        case 'godziny-usun': {
          if (await P.potwierdz('Wrócić do godzin zmian?', 'Spóźnienia tej osoby będą liczone od startu zmiany.', 'Wróć'))
            await wykonaj(() => api('POST', 'godziny', { pracownik, od: '', do: '' }), 'Osoba wróciła do godzin zmian');
          break;
        }
        case 'odepnij': {
          if (await P.potwierdz('Odpiąć brelok?', 'Osoba nie będzie mogła odbijać się tym brelokiem, aż przypiszesz nowy.', 'Odepnij'))
            await wykonaj(() => api('POST', 'karty', { pracownik, odepnij: true }), 'Brelok odpięty');
          break;
        }
        default: break;
      }
    });

    korzen.addEventListener('change', ev => {
      if (ev.target.dataset && ev.target.dataset.grafik !== undefined) {
        const { pracownik, dzien } = ev.target.dataset;
        wykonaj(() => api('POST', 'grafik', { pracownik, dni: [dzien], zmiana: ev.target.value || null }), '');
        return;
      }
      const p = ev.target.dataset && ev.target.dataset.pole;
      if (p === 'od' || p === 'do') { S[p] = ev.target.value; if (S.od && S.do) wczytaj(); }
    });
    korzen.addEventListener('toggle', ev => {
      if (ev.target.classList && ev.target.classList.contains('rcp-lista')) S.listaOtwarta = ev.target.open;
      const jak = ev.target.dataset && ev.target.dataset.jak;   // czytelność 2 — RCP: „Jak to działa” zostaje rozwinięte po odświeżeniu
      if (jak) { if (ev.target.open) S.jakOtwarte.add(jak); else S.jakOtwarte.delete(jak); }
    }, true);
    korzen.addEventListener('input', ev => {
      if (ev.target.name === 'lista' && S.lista) S.lista = { tekst: ev.target.value, podglad: null };   // zmiana tekstu unieważnia podgląd
      if (ev.target.dataset && ev.target.dataset.pole === 'szukaj') { S.szukaj = ev.target.value; rysujTresc(); }
    });

    korzen.addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, blad = f.querySelector('.blad');
      const pokazBlad = t => { if (blad) { blad.textContent = t; blad.hidden = !t; } };
      if (f.classList.contains('rcp-korekta')) {
        const wiersz = f.closest('[data-pracownik]');
        const czas = f.czas.value ? new Date(f.czas.value).toISOString() : '';
        await wykonaj(() => api('POST', 'korekta', { pracownik: wiersz.dataset.pracownik, rodzaj: f.rodzaj.value, czas, powod: f.powod.value.trim() }), 'Odbicie dodane');
      } else if (f.classList.contains('rcp-lista-formularz')) {
        S.lista = { tekst: f.lista.value, podglad: null };
        try {
          S.lista.podglad = await api('POST', 'import', { lista: f.lista.value });
          S.listaOtwarta = true; pokazBlad(''); rysujTresc();
        } catch (e) { pokazBlad(tekstBledu(e)); }
      } else if (f.classList.contains('rcp-pula-formularz')) {
        await wykonaj(() => api('POST', 'pule', { pracownik: f.dataset.pracownik, rok: f.rok.value, dni: f.dni.value }), 'Pula urlopu zapisana');
      } else if (f.classList.contains('rcp-godziny-biura-formularz')) {
        try {
          const w = await api('POST', 'godziny-biura', { od: f.od.value, do: f.do.value });
          P.komunikat('Godziny biura: ' + W.rcpGodzinyOpis(w.godziny_biura), 'ok'); await wczytaj();
        } catch (e) { pokazBlad(tekstBledu(e)); }
      } else if (f.classList.contains('rcp-godziny-formularz')) {
        try {
          const w = await api('POST', 'godziny', { pracownik: f.pracownik.value, od: f.od.value, do: f.do.value });
          P.komunikat('Godziny zapisane: ' + W.rcpGodzinyOpis(w.godziny), 'ok'); await wczytaj();
        } catch (e) { pokazBlad(tekstBledu(e)); }
      } else if (f.classList.contains('rcp-karta-formularz')) {
        try {
          const w = await api('POST', 'karty', { pracownik: f.pracownik.value, karta: f.karta.value.trim() });
          P.komunikat(`Brelok przypisany: ${w.nazwa}`, 'ok'); f.karta.value = ''; await wczytaj();
        } catch (e) { pokazBlad(tekstBledu(e)); }
      } else if (f.classList.contains('rcp-eksport')) {
        S.od = f.od.value; S.do = f.do.value; S.eksport = { format: f.format.value, wszystkie: f.wszystkie.checked };
        try {
          const w = await api('GET', `eksport?od=${S.od}&do=${S.do}&format=${S.eksport.format}${S.eksport.wszystkie ? '&wszystkie=1' : ''}`);
          if (!w.wiersze) { pokazBlad('Brak zatwierdzonych dni w tym okresie — nie ma czego pobrać.'); return; }
          pokazBlad('');
          const blob = new Blob(['﻿' + w.tresc], { type: S.eksport.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = w.nazwa_pliku;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          P.komunikat(`Pobrano ${w.nazwa_pliku} (${w.wiersze} wierszy)`, 'ok');
        } catch (e) { pokazBlad(tekstBledu(e)); }
      }
    });
  }

  function rysuj(el) {
    // Inna osoba na tym samym ekranie (Prezes ↔ kierownik) — szkielet i dane od nowa, Prezes na „Dziś” albo „Dni”.
    if (!korzen || !el.contains(korzen) || korzen.dataset.podglad !== String(podglad())) {
      if (podglad()) { if (!czesci().some(([k]) => k === S.czesc)) S.czesc = 'dzis'; S.karty = null; S.wnioski = null; S.osoby = null; }
      korzen = null; zbudujSzkielet(el); rysujTresc(); wczytaj(); return;
    }
    // Panel woła rysuj() przy każdym zdarzeniu z huba — dane odświeżamy tylko co minutę i tylko na liście dni.
    if ((S.czesc === 'dzis' || S.czesc === 'dni' || S.czesc === 'zestawienie' || S.czesc === 'wnioski') && Date.now() - ostatnieOdswiezenie > ODSWIEZ_MS) wczytaj();
  }

  /* P21 (audyt 10.12): wejście w RCP od razu na wybranej części (np. z Ustawień → Urlopy i z powiadomienia o wniosku #rcp na „Wnioski urlopowe”). */
  function otworz(cz) {
    if (!czesci().some(([k]) => k === cz)) return;
    S.czesc = cz; S.blad = '';
    const byl = !!korzen;                      // bez szkieletu klik w zakładkę zbuduje go i wczyta dane sam
    const t = document.querySelector('.zakladki [data-widok="rcp"]');
    if (t) t.click();                          // na telefonie pozycja jest na liście „Więcej” (w pasku schowana) — klik programowy działa
    if (byl && korzen) { rysujTresc(); wczytaj(); }
  }

  P.widoki.rcp = { rysuj, otworz };
})();
