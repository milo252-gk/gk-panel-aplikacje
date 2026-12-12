/* Panel Zarządczy GK — części „Jakość” i „Awarie” sekcji Wyniki (dawny ekran Wskaźniki; od 2026-12-10 jedna sekcja z Wynikami —
   właściciel: „Wskaźniki i Wyniki chyba powinny być w jednej rozbudowanej i przebudowanej sekcji”, „Wskaźniki bez powtórzeń”).

   Liczy widok.js (W.wskazniki — testowane) jedną regułą Hala.wskaznikiOkresu: okresy, które Panel trzyma w pamięci (2 doby — działa też
   bez sieci), z pamięci; dłuższe (tydzień, miesiąc, zakres) — hub tą samą regułą (GET /api/v1/panel/wskazniki, panel/serwer/rozszerzenie.py).
   Zadań tu NIE liczymy: „Zadania w terminie”, działy i osoby liczy wyłącznie HalaWyniki (wyniki-widok.js) — jedna reguła (wg terminu).
   Po jednym bloku na temat: Jakość = kafelki braków i prób + koło wad z PEŁNEJ listy (P02: cztery największe, „Inne” = naprawdę reszta,
   w środku suma wszystkich, reszta w zwiniętej liście); Awarie = kafelki + jedna lista „Przestój na linię” (paski w kolejności linii
   ze słownika — bez drugiego wykresu tych samych liczb). Czasy krótsze niż minuta — „< 1 min” (HalaMiary.czas, P25).
       Panel.wynikiZakladu.czesci(d, okno, { inneOtwarte }) → { gotowe: false, tekst } | { gotowe: true, jakosc, awarie, zrodlo }   (HTML części) */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, esc } = P;
  const M = window.HalaMiary;
  const G = window.PanelWykresy;
  const zHuba = new Map();                  // 'od|do' → {wynik, kiedy} — przerysowanie nie pyta huba przy każdym zdarzeniu
  const wToku = new Set();
  const bledyHuba = new Map();              // 'od|do' → {tekst, do} — po błędzie nie pytamy co sekundę

  const ODSWIEZ_MS = 60000;
  const czas = ms => M.czas(ms);
  const info = klucz => M.przycisk(klucz);

  async function pobierz(klucz, okno) {
    if (wToku.has(klucz)) return;
    const b = bledyHuba.get(klucz);
    if (b && Date.now() < b.do) return;
    const stary = zHuba.get(klucz);
    if (stary && hala.teraz() - stary.kiedy <= ODSWIEZ_MS) return;
    wToku.add(klucz);
    const q = new URLSearchParams({ od: new Date(okno.od).toISOString(), do: new Date(okno.do).toISOString() });
    try {
      const wynik = await hala.zapytaj('GET', `/api/v1/panel/wskazniki?${q}`);
      const wpis = { wynik, kiedy: hala.teraz() };
      zHuba.set(klucz, wpis);
      // Sprzątanie pamięci po 5 min — tylko tego wpisu (nowszy z odświeżenia co minutę zostaje, bez „Liczę…” na ekranie).
      setTimeout(() => { if (zHuba.get(klucz) === wpis) zHuba.delete(klucz); }, 5 * 60000);
      bledyHuba.delete(klucz);
    } catch (e) {
      const tekst = e && e.kod === 403 ? 'To konto nie widzi jakości i awarii z serwera.'
        : e && e.kod ? `Serwer nie policzył jakości i awarii: ${P.komunikatBledu(e)}`
        : 'Dłuższy okres liczy serwer — brak połączenia. Spróbuj za chwilę albo wybierz „Dziś” lub „Ta zmiana”.';
      bledyHuba.set(klucz, { tekst, do: Date.now() + 60000 });
    } finally {
      wToku.delete(klucz);
      P.narysuj();
    }
  }

  // Kafelek GK (blok GK-KAFELKI): podpis, liczba, opcjonalny dopisek, „i” w prawym górnym rogu; stan = kolor liczby (K-P10).
  const kafel = (klucz, wartosc, klasa, dopisek) => `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}" title="${esc(M.title(klucz))}"><span class="etykieta">${esc(M.DEFINICJE[klucz].nazwa)}</span><b>${esc(wartosc)}</b>${dopisek ? `<small>${esc(dopisek)}</small>` : ''}${info(klucz)}</div>`;
  const naglowek = (klucz, dopisek) => `<h4 title="${esc(M.title(klucz))}">${esc(M.DEFINICJE[klucz].nazwa)}${info(klucz)}${dopisek ? ` <span class="slaby">${dopisek}</span>` : ''}</h4>`;
  const odmianaAwarii = n => (n === 1 ? 'awaria' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'awarie' : 'awarii');

  /* Koło wad (P02): segmenty z PEŁNEJ listy (G.kategorie: cztery największe + „Inne” = suma reszty), środek = suma wszystkich wad;
     pod kołem zwinięta lista tego, co jest w „Inne” (żadna wada nie znika). */
  function wady(w, otwarte) {
    if (!w.wady.length) return `<p class="pusto ok">${w.proby ? 'Bez wad w próbach' : 'Brak prób w tym okresie'}</p>`;
    const segmenty = G ? G.kategorie(w.wady.map(p => ({ nazwa: p.nazwa, ile: p.ile }))) : [];
    const kolo = G ? G.kolo(segmenty, { tytul: 'Wady w próbach', srodek: w.sumaWad, podpis: 'szt. wad' }).html : '';
    const reszta = w.wady.slice(segmenty.length && segmenty[segmenty.length - 1].nazwa === 'Inne' ? segmenty.length - 1 : w.wady.length);
    return `${kolo}${reszta.length ? `<details class="wyniki-inne"${otwarte ? ' open' : ''}><summary>Co jest w „Inne” (${reszta.length})</summary><ul>${reszta.map(p =>
      `<li><span>${esc(p.nazwa)}</span> <b>${p.ile} szt.</b> <span class="slaby">${W.procent(p.proc)} %</span></li>`).join('')}</ul></details>` : ''}`;
  }

  function jakosc(w, otwarte) {
    return `<div class="wyniki-uklad-jakosc">
      <div class="gk-kafelki bez-karty hala-kafelki wyniki-kafle-boczne">
        ${kafel('braki', w.brakiProc === null ? '—' : `${W.procent(w.brakiProc)} %`, w.brakiProc ? 'pilne' : 'zero', w.sprawdzone ? `${w.braki} z ${w.sprawdzone} szt.` : '')}
        ${kafel('proby_okresu', w.proby, w.proby ? '' : 'zero', w.proby ? `sprawdzone ${w.sprawdzone} szt.` : '')}
      </div>
      <section class="wykres-karta">${naglowek('wady')}${wady(w, otwarte)}</section>
    </div>`;
  }

  function awarie(w) {
    const lista = w.naMaszyne ? w.maszyny : w.linie;
    return `<div class="gk-kafelki bez-karty hala-kafelki wyniki-kafle-awarii">
        ${kafel('awarie', w.awarie, w.awarie ? '' : 'zero')}
        ${kafel(w.naMaszyne ? 'zatrzymania_maszyn' : 'zatrzymania', w.zatrzymania, w.zatrzymania ? 'pilne' : 'zero')}
        ${kafel('przestoj', czas(w.przestojMs), w.przestojMs ? 'pilne' : 'zero')}
        ${kafel('reakcja', czas(w.reakcjaMs), w.reakcjaMs === null ? 'zero' : '')}
        ${kafel('mttr', czas(w.mttrMs), w.mttrMs === null ? 'zero' : '')}
        ${kafel('mtbf', czas(w.mtbfMs), w.mtbfMs === null ? 'zero' : '')}
      </div>
      <section class="wykres-karta wyniki-przestoj">${naglowek(w.naMaszyne ? 'przestoj_maszyny' : 'przestoj_linie')}
        ${lista.map(k => `<div class="pasek-wsk">
          <span class="nazwa">${esc(k.nazwa)}</span>
          <span class="slupek"><i style="width:${k.proc}%"></i></span>
          <span class="liczba">${esc(czas(k.przestojMs))}</span>
          <span class="slaby">${k.awarie} ${odmianaAwarii(k.awarie)}${k.zatrzymania ? ` · zatrzymania ${k.zatrzymania}` : ''}${k.mttrMs !== null ? ` · naprawa średnio ${esc(czas(k.mttrMs))}` : ''}</span>
        </div>`).join('') || (w.naMaszyne ? '<p class="pusto ok">Bez awarii w tym okresie</p>' : '<p class="pusto">Brak linii</p>')}
      </section>`;
  }

  /* Części Jakość i Awarie za okno {od, do}. Okres w pamięci Panelu (od wczoraj) — od razu; dłuższy — z serwera (pierwszy raz „Liczę…”). */
  function czesci(d, okno, opcje) {
    let gotowe = null, zrodlo = '';
    if (!W.zakresZPamieci(okno, d.teraz)) {
      // Osoba w kluczu: wynik z serwera zależy od roli (kierownik działu dostaje swój dział) — po przelogowaniu nie bierzemy cudzego.
      const klucz = `${(hala.pracownik && hala.pracownik.id) || ''}|${okno.od}|${okno.do}`;
      const z = zHuba.get(klucz);
      if (!z) {
        const b = bledyHuba.get(klucz);
        pobierz(klucz, okno);
        return { gotowe: false, tekst: b && Date.now() < b.do ? b.tekst : 'Liczę na serwerze…' };
      }
      gotowe = z.wynik;
      zrodlo = `policzone przez serwer o ${W.godzina(z.kiedy)}`;
      // Audyt 11.12 (P6): „Dziś” liczy się na żywo z pamięci, a „Miesiąc” z serwera trzymał wynik 5 min — nowa awaria była w Dziś,
      // a w Miesiącu nie. Starszy niż minuta wynik pokazujemy dalej, ale w tle liczymy od nowa (pobierz sam przerysuje ekran).
      if (hala.teraz() - z.kiedy > ODSWIEZ_MS) pobierz(klucz, okno);
    }
    // Zadań tu nie liczymy (zlecenia: []) — robi to HalaWyniki; z serwera przychodzi gotowe podsumowanie (pole zadań pomijamy).
    // R3 (11.12, „tylko swój dział”): Lider UR — same awarie, Kierownik KJ — same próby; serwer zawęża tak samo (panel/serwer).
    const tylko = (opcje && opcje.czesci) || null;
    const w = W.wskazniki({ awarie: !tylko || tylko.includes('awarie') ? hala.obiekty('awaria') : [],
                            proby: !tylko || tylko.includes('jakosc') ? hala.obiekty('proba') : [], zlecenia: [],
                            slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, okno, gotowe });
    return { gotowe: true, jakosc: jakosc(w, !!(opcje && opcje.inneOtwarte)), awarie: awarie(w), zrodlo };
  }

  /* Które części (Jakość, Awarie) widzi ta osoba: kierownik zakładu, Menedżer, Prezes — obie (cały zakład); Lider UR — Awarie,
     Kierownik KJ — Jakość (R3, decyzja właściciela 11.12: „tak, tylko swój dział”); reszta (także Lider Magazynu) — żadnej. */
  function czesciDlaRol(role) {
    const r = role || [];
    if (r.some(x => x === 'kierownik' || x === 'admin') || Hala.jestPrezesem(r)) return ['jakosc', 'awarie'];
    return [...(r.includes('kierownik_kj') ? ['jakosc'] : []), ...(r.includes('kierownik_ur') ? ['awarie'] : [])];
  }

  P.wynikiZakladu = { czesci, czesciDlaRol };
})();
