/* Zlecenia od kierownika — wspólny ekran działów (Lider = produkcja, UR, KJ). Decyzja właściciela 2026-09-28:
   kierownik w Panelu zleca zadania działom, a dział je przyjmuje, wykonuje albo zgłasza, że nie może.
   D31 (2026-10-01): kierownik może wymagać zdjęcia i notatki — jak dowód dostawy w GK Trasy, bez nich „Wyślij”
   jest nieaktywny (a hub i tak by odrzucił). 2026-10-13: także skan kodu QR maszyny zlecenia (naklejka HALA:M:… z Panelu)
   — dowód, że ktoś przy niej był; skaner ze wspólnego skaner.js, kod innej maszyny nie przechodzi. Termin po ludzku: „do 14:00 (za 25 min)”, „po terminie o 1 h 20 min”.

   Jeden plik dla trzech aplikacji, bo ekran ma wyglądać i działać wszędzie tak samo (jak skaner.js).
   Dane i zapis wyłącznie przez hala.js (hala.obiekty('zlecenie'), hala.zapisz, hala.dodajPlik). Aplikacja musi
   mieć 'zlecenie' w Hala.utworz({ typy }).

     <script src="../wspolne/zlecenia.js"></script>
     HalaZlecenia.rysuj(el, hala, { dzial: 'ur' });                         // ekran listy z przyciskami
     HalaZlecenia.doZrobienia(hala, { dzial: 'produkcja', linia: 'L1' });    // liczba na plakietkę
     HalaZlecenia.rysujZalegle(miejsce, hala, { dzial: 'ur' }, () => UR.idz('zlecenia'));   // czerwona karta na ekranie głównym
     HalaZlecenia.sledz(hala, () => ({ dzial: 'ur' }), z => UR.komunikat(`Nowe zlecenie: ${z.dane.tytul}`));

   „Zrobione” i „Nie mogę” otwierają formularz W KARCIE (zdjęcia z aparatu, notatka / powód). Stan formularza
   trzymamy tutaj, bo aplikacje przerysowują ekran przy każdym zdarzeniu z hali — inaczej wpisany tekst i zrobione
   zdjęcia znikałyby w trakcie. */
(function (global) {
  'use strict';

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DO_ZROBIENIA = new Set(['nowe', 'przyjete']);
  const WYSLANE = new Set(['wykonane', 'odrzucone']);
  const MAKS_ZDJEC = 9;                                // właściciel 2026-11-24: „Limit to 9 zdjęć” (hub nie limituje zdjęć wykonania)

  /* Przepadło (D35): hub już oznaczył albo minęło `wazne_do`, a dział nie zdążył. */
  // 2026-11-19 (właściciel): zadanie zmianowe, którego NIKT NIE PRZYJĄŁ (status „nowe”), wygasa 5 min przed końcem zmiany
  // (hub: WYGASANIE_NIEPRZYJETYCH_MIN) i nie przechodzi na następną zmianę.
  const WYGASANIE_NIEPRZYJETYCH_MS = 5 * 60000;
  // Nieprzyjęte = nikt go nie wziął: brak `przyjal` i żadnego postępu (checklista rozpoczęta bez „Przyjmij” jest w robocie).
  // Bliźniak: hala.py `nieprzyjete`.
  const maPostep = d => ['wykonane', 'pominiete', 'postep', 'pozycje_odebrane', 'pozycje_zwrocone']
    .some(k => { const v = d[k]; return v && (Array.isArray(v) ? v.length : typeof v === 'object' ? Object.keys(v).length : true); });
  const nieprzyjete = z => (z.status === 'nowe' || z.status === 'przepadlo') && !(z.dane || {}).przyjal && !maPostep(z.dane || {});
  function przepadlo(z, teraz) {
    if (z.status === 'przepadlo') return true;
    const wazne = Date.parse((z.dane || {}).wazne_do) - (z.status === 'nowe' && nieprzyjete(z) ? WYGASANIE_NIEPRZYJETYCH_MS : 0);
    return DO_ZROBIENIA.has(z.status) && !isNaN(wazne) && typeof teraz === 'number' && wazne <= teraz;
  }

  /* D55 (właściciel 2026-10-13): „Możesz wykonać zlecenie nawet po określonym czasie, ale szef zobaczy, że się spóźniło” —
     zadanie zmianowe po końcu swojej zmiany (przepadło) dział widzi jeszcze przez dobę jako zaległe; „Zrobione” idzie
     do kierownika ze spóźnieniem (hub przyjmuje zlecenie.wykonane z „przepadlo”). Potem znika jak dotąd (D35). */
  const DOBA_MS = 86400000;
  function poCzasieDoZrobienia(z, teraz) {
    if (!przepadlo(z, teraz)) return false;
    if (nieprzyjete(z)) return false;                  // nieprzyjęte wygasło — nie wisi jako zaległe u następnej zmiany
    const d = z.dane || {};
    const od = Date.parse(d.wazne_do || d.czas_przepadniecia);
    return !isNaN(od) && typeof teraz === 'number' && teraz - od < DOBA_MS;
  }

  /* D55: zlecenie dla konkretnej osoby widzi ona i kierownicy (widziWszystkie); reszta działu — tylko gdy ta osoba
     ma dziś urlop (jej zadania przechodzą wtedy na cały dział). Bez `ja` (testy, Panel) — widać wszystko. */
  function widoczneDla(d, o) {
    // D76: zlecenie kierownika zakładu dla działu „do kierownika działu” — dopóki go nie przekaże albo nie rozdzieli,
    // widzą je tylko kierownicy (mechanik czy kontroler dostanie swoją część, a nie całość do wyrywania sobie).
    if (d.do_kierownika === true && !d.wykonawca) return !o.ja || !!o.widziWszystkie;
    // W3 (właściciel 2026-11-26; bliźniak hala.py → blad_cudzego_przyjecia): zlecenie UR przyjęte przez kolegę robi on albo nadzór —
    // inny mechanik go nie widzi (hub i tak odrzuciłby jego „Zrobione”). Urlop przyjmującego oddaje zlecenie działowi.
    if (d.dzial === 'ur' && d.przyjal && o.ja && d.przyjal !== o.ja && !o.widziWszystkie
        && !(o.dzien && o.H && o.H.naUrlopie && o.H.naUrlopie(o.slowniki, d.przyjal, o.dzien))) return false;
    if (!d.wykonawca || !o.ja || d.wykonawca === o.ja || o.widziWszystkie) return true;
    return !!(o.dzien && o.H && o.H.naUrlopie && o.H.naUrlopie(o.slowniki, d.wykonawca, o.dzien));
  }

  /* Zlecenie bez linii widzą wszyscy w dziale; z linią — gdy pasuje do `linia` (lider) i do listy `linie` (mistrz). */
  const naLinii = (d, o) => !d.linia || ((!o.linia || d.linia === o.linia) && (!o.linie || !o.linie.length || o.linie.includes(d.linia)));

  /* Czysta funkcja (testy: wspolne/testy/reduktor-testy.js): zlecenia działu, dla produkcji tylko tej linii
     (albo bez linii); moje = id osoby → tylko przypisane jej albo przez nią przyjęte. Najpierw ZALEGŁE (od
     najstarszego terminu — jak „Zaległe dostawy” w GK Trasy: to, co miało być zrobione, idzie przed nowym),
     potem reszta do zrobienia (pilne, najbliższy termin, najstarsze), na końcu wysłane do kierownika.
     Zaległe = do zrobienia i po terminie; bez terminu — zlecone przed początkiem bieżącej zmiany (poczatekZmiany,
     ms), czyli przeszło z poprzedniej zmiany albo dnia i nikt go nie zamknął.
     D35: zadanie zmianowe (`wazne_do` = koniec jego zmiany) PRZEPADA z końcem zmiany — dział go już nie widzi, nawet
     zanim hub (automat co minutę) wyśle „zlecenie.przepadlo”, i nie dostaje go jako zaległe na następnej zmianie.
     zostaw = id zlecenia z otwartym formularzem „Zrobione”: zostaje do wysłania (zrobione przed końcem zmiany).
     linie = lista linii (mistrz z liniami zaznaczonymi w Panelu, D34 2026-10-07): zlecenia bez linii albo z jedną z nich.
     D47: zlecenie ZAPLANOWANE przez kierownika zakładu na później (status „zaplanowane”) dział widzi dopiero, gdy hub je
     zleci (zlecenie.aktywowane → „nowe”) — wcześniej nie ma go ani na liście, ani na plakietce, ani w zaległych. */
  /* Status zlecenia po słowniku GK (właściciel 2026-11-18, bliźniak W.etykietaZlecenia w panel/web/widok.js — oba pilnowane testem):
     czeka na odbiór = „Do odbioru”, odebrane = „Odebrane”; „Nie mogę” odebrane przez kierownika to osobno „Pominięte — odebrane”
     (nie wygląda jak wykonane); zatwierdzone automatycznie i reszta — etykieta serwera. Tylko napis: status, kontrakt i dane bez zmian. */
  function etykietaStatusu(z, d) {
    d = d || {};
    if (z.status === 'wykonane') return 'Do odbioru';
    if (z.status === 'zamkniete' && !d.zatwierdzone_automatycznie) return d.odrzucil && !d.wykonal ? 'Pominięte — odebrane' : 'Odebrane';
    if (z.status === 'nowe' && d.czas_zwrotu) return 'Zwrócone';   // test nocny 20.12: zwrot od kierownika nie wygląda jak świeże „Nowe”
    return z.etykieta || z.status;
  }

  function wiersze(lista, { dzial, linia, linie, moje, pracownicy, teraz, H, poczatekZmiany, zostaw, ja, widziWszystkie, slowniki, dzien, tylko,
                            pracownik, dzialyKontraktu, zamkniecieMin }) {
    // Zadanie zrobione przez automat huba (`system`) — po ludzku, jak w Historii (dzialania.js); WZ od magazynu (1.48.0) — skąd przyszło.
    const nazwa = id => { if (!id) return null; const p = (pracownicy || []).find(x => x.id === id); return p ? p.nazwa : id === 'system' ? 'Serwer (automat)' : id; };
    // §1d (16.12): jeden zapis daty w hali — „Dziś, 14:30”, „16.12, 14:30” (Hala.dataGodzina; teraz z listy, żeby wynik nie zależał od zegara).
    const godz = t => { const ms = Date.parse(t); if (isNaN(ms)) return null; return H.dataGodzina(ms, teraz); };
    // D76: część rozdzielonego zlecenia, którego całość jest na liście, stoi pod całością (postęp z osobami) — kierownik
    // działu nie dostaje drugi raz tych samych zadań jako osobnych kart. Własna część zawsze jest osobną kartą.
    const poId = new Map((lista || []).filter(Boolean).map(z => [z.id, z]));
    const podCaloscia = d => !!d.nadrzedne && poId.has(d.nadrzedne) && (!ja || d.wykonawca !== ja)
      && widoczneDla((poId.get(d.nadrzedne).dane || {}), { ja, widziWszystkie, slowniki, dzien, H });
    return (lista || [])
      .filter(z => z && z.status !== 'zaplanowane' && (z.aktywny || z.status === 'przepadlo')
        && (!przepadlo(z, teraz) || z.id === zostaw || poCzasieDoZrobienia(z, teraz)))
      .filter(z => (z.dane || {}).dzial === dzial && naLinii(z.dane || {}, { linia, linie })
        && widoczneDla(z.dane || {}, { ja, widziWszystkie, slowniki, dzien, H }) && (z.id === tylko || !podCaloscia(z.dane || {})))
      .filter(z => !moje || (z.dane || {}).wykonawca === moje || (z.dane || {}).przyjal === moje)
      .filter(z => !tylko || z.id === tylko)          // D60: Panel „▶ Wykonaj” — ekran wykonania jednego zlecenia
      .map(z => {
        const d = z.dane || {};
        const termin = Date.parse(d.termin);
        const doZrobienia = DO_ZROBIENIA.has(z.status) || z.status === 'przepadlo';   // przepadłe tylko z otwartym formularzem
        const opis = doZrobienia && H.opisTerminu ? H.opisTerminu(d.termin, teraz) : null;
        const czasMs = Date.parse(d.czas_zlecenia);
        const poTerminie = !isNaN(termin) && doZrobienia && termin < teraz;
        const zPoprzedniejZmiany = doZrobienia && isNaN(termin) && typeof poczatekZmiany === 'number' && !isNaN(poczatekZmiany)
          && !isNaN(czasMs) && czasMs < poczatekZmiany;
        const poCzasie = doZrobienia && przepadlo(z, teraz);           // D55: po końcu zmiany — jeszcze można zrobić
        // Okno „od–do” (2026-10-26): przed godziną „od” zlecenie jest widoczne, ale nie do zrobienia (hub też odrzuci).
        const odMs = Date.parse(d.od);
        const przedZl = doZrobienia && !isNaN(odMs) && odMs > teraz;
        const maszyny = maszynyZlecenia(d), pozycje = pozycjeWiersza(d, teraz, H);      // liczone raz na wiersz
        return {
          id: z.id, numer: z.numer || '—', status: z.status, etykieta: etykietaStatusu(z, d),
          przyjete: !!d.przyjal, dzial: d.dzial || null,
          tytul: d.tytul || '', opis: d.opis || '', pilne: d.priorytet === 'pilne', maszyna: d.maszyna || null, linia: d.linia || null,
          dlaKogo: nazwa(d.wykonawca), zlecil: d.zrodlo && d.zrodlo.program === 'trasy' ? 'GK Strefa Płyt' : nazwa(d.zlecil), kiedy: godz(d.czas_zlecenia), termin: godz(d.termin),
          terminMs: isNaN(termin) ? null : termin, terminOpis: opis ? opis.tekst : null,
          poTerminie, zalegle: poTerminie || zPoprzedniejZmiany || poCzasie, poCzasie,
          // Klucz kolejki zaległych: termin, a bez terminu chwila zlecenia (najdłużej czeka = pierwsze).
          zalegleOd: poTerminie ? termin : zPoprzedniejZmiany ? czasMs : poCzasie ? (Date.parse(d.wazne_do) || czasMs) : null,
          zalegleOpis: poCzasie ? 'zmiana się skończyła — zrób i tak, kierownik zobaczy spóźnienie'
            : poTerminie ? (opis ? opis.tekst : 'po terminie') : zPoprzedniejZmiany ? `z poprzedniej zmiany (zlecone ${godz(d.czas_zlecenia)})` : null,
          doZrobienia, wyslane: WYSLANE.has(z.status),
          odMs: isNaN(odMs) ? null : odMs, odGodz: godz(d.od), przed: przedZl,
          wymagajZdjecia: d.wymagaj_zdjecia === true, wymagajNotatki: d.wymagaj_notatki === true, stale: !!d.stale,
          bezOdbioru: d.bez_odbioru === true,
          wymagajWz: d.wymagaj_wz === true,    // 1.53.0: „Załaduj auto · transport wewnętrzny” — „Zrobione” z plikiem WZ (Hala.bladWzZadania)
          // 1.51.0 (właściciel 17.12): „Przyjmuję” zostaje tylko przy zadaniach zmianowych (koniec zmiany `wazne_do`: checklisty,
          // „Przyjmuję zadania”, wygasanie nieprzyjętych, „Zamknąć zmianę?”). Zwykłe zadanie: od razu „Zrobione” albo „Nie mogę”.
          zmianowe: !!d.wazne_do,          // 1.48.0: WZ od magazynu — serwer zamyka zadanie sam, pozycji się nie pomija
          // D56: kilka maszyn jednego zlecenia, postęp krok po kroku (zlecenie.postep) i czynność, która zalicza sama.
          maszyny, wymagajSkanu: d.wymagaj_skanu === true && maszyny.length > 0,
          postep: [].concat(d.postep || []), juz: juzZrobione(d), czynnosc: d.czynnosc || null,
          // D67: checklista — pozycje do odhaczenia (każda z godziną i wymaganiami) zamiast jednego „Zrobione”.
          pozycje, postepPozycji: H && H.postepPozycji ? H.postepPozycji(d) : null,
          // Maszyny, które jeszcze trzeba zeskanować w pozycjach tej checklisty (menu po skanie QR maszyny).
          // Zlecenie przed godziną „od”, pozycje z czynnością (zalicza je formularz) i maszyny już zeskanowane nie wchodzą do menu po skanie.
          maszynySkanu: przedZl ? [] : [...new Set(pozycje.filter(q => q.wymagajSkanu && !q.czynnosc
            && (q.stan === 'czeka' || q.stan === 'po-terminie')).flatMap(q => q.maszyny.filter(m => !q.skany.includes(m))))],
          uwagiZwrotu: d.uwagi_zwrotu || null, czas: d.czas_zlecenia || '',
          zdjecia: [].concat(d.zdjecia || []), zdjeciaWykonania: [].concat(d.zdjecia_wykonania || []),
          // D76: „do kierownika działu”, rozdział (postęp z osobami), część całości, „Przekaż” / „Rozdziel” dla kierownika działu.
          doKierownika: d.do_kierownika === true && !d.wykonawca && z.status === 'nowe', rozdzielone: z.status === 'rozdzielone',
          rozdzial: rozdzialWiersza(z, lista, nazwa, H, H && H.widziRozdzial ? H.widziRozdzial(z, pracownik, dzialyKontraktu) : false, godz),
          czesc: !!d.nadrzedne, uwagiPrzekazania: d.uwagi_przekazania || null,
          dzialania: H && H.mozeRozdzielic ? H.mozeRozdzielic(z, pracownik, dzialyKontraktu) : { przekaz: false, rozdziel: false },
          // 1.33.0 („Zamknąć zmianę?”): pozycje zamknięte jako niewykonane i — dla osoby, która przyjęła niepełną checklistę — okno
          // „do końca zmiany zostało nie więcej niż pytanie_min minut” (wtedy karta ma „Zamknij z tym, co jest”).
          niewykonane: [].concat(d.niewykonane || []),
          zamkniecieZmiany: !!(H && H.oknoZamknieciaZmiany && ja && d.przyjal === ja && H.oknoZamknieciaZmiany(z, teraz, zamkniecieMin)),
          codziennie: H && H.codzienneZadanie ? H.codzienneZadanie(z, teraz) : null,      // 1.47.0 — patrz plakietkiCodziennie
          spedycja: zaladunekZadania(d),              // 17.12: „Załaduj auto” — przycisk „Otwórz Spedycję” (po źródle, nie po tytule)
        };
      })
      .sort((a, b) => (b.doZrobienia - a.doZrobienia) || (b.zalegle - a.zalegle)
        || (a.zalegle && b.zalegle ? a.zalegleOd - b.zalegleOd : 0) || (b.pilne - a.pilne)
        // Właściciel 2026-11-19: zaległe i pilne zostają na górze, a w grupach od najnowszych (czas zlecenia, nie termin).
        || String(b.czas).localeCompare(String(a.czas)));
  }

  /* D76: postęp rozdzielonego zlecenia do karty — „2/3 zrobione” i osoby ze znakiem stanu ich części (Hala.postepRozdzialu,
     bliźniak huba: gotowe = hub sam zgłasza wykonanie całości). null — zlecenie nie było rozdzielone. Panel ma swoją kopię
     w widok.js (te same znaki). D76 (właściciel 2026-10-19: wgląd w postęp dla upoważnionych): widzi = Hala.widziRozdzial
     (kierownik działu, kto zlecił, kto rozdzielił, kierownik zakładu, admin) — wtedy też `czesci`: stan, kiedy zrobione,
     notatki, zdjęcia, powód „Nie mogę” każdej części. Wykonawca części widzi swoją kartę, cudzych notatek i zdjęć nie. */
  const ZNAK_CZESCI = { wykonane: '✓', zamkniete: '✓', odrzucone: '✗', przepadlo: '✗', przyjete: '▶' };
  const STAN_CZESCI = { wykonane: 'zrobione', zamkniete: 'zrobione', odrzucone: 'nie może', przepadlo: 'przepadło', przyjete: 'w robocie' };
  function rozdzialWiersza(z, lista, nazwa, H, widzi, godz) {
    const p = H && H.postepRozdzialu ? H.postepRozdzialu(z, lista) : null;
    if (!p) return null;
    return { wszystkie: p.wszystkie, zrobione: p.zrobione, gotowe: p.gotowe, tekst: `${p.zrobione}/${p.wszystkie} zrobione`,
             osoby: p.czesci.map(c => ({ id: c.id, kto: nazwa(c.wykonawca) || '—', status: c.status, znak: ZNAK_CZESCI[c.status] || '○' })),
             czesci: widzi && H.szczegolyRozdzialu ? H.szczegolyRozdzialu(z, lista).map(c => ({
               id: c.id, kto: nazwa(c.wykonawca) || '—', znak: ZNAK_CZESCI[c.status] || '○', stan: STAN_CZESCI[c.status] || 'czeka',
               kiedy: c.czasWykonania && godz ? godz(c.czasWykonania) : null, notatka: c.notatki.join(' · ') || null,
               zdjecia: c.zdjecia, powod: c.powod })) : null };
  }

  /* D76: „Rozdziel” — z całości (rodzic) dla każdej wybranej osoby zlecenie podrzędne (te same pola, osoba, nadrzedne;
     opcjonalnie dopisana jej część w opisie) i zdarzenie zlecenie.rozdzielone. Czysta funkcja (testy: reduktor-testy.js);
     zapis: najpierw części, potem rozdzielone — hub sprawdza, że części już są. nowyId() — hala.nowyId. */
  const POLA_CZESCI = ['tytul', 'opis', 'dzial', 'priorytet', 'linia', 'maszyna', 'maszyny', 'termin', 'wazne_do', 'zmiana', 'zdjecia',
                       'wymagaj_zdjecia', 'wymagaj_notatki', 'wymagaj_skanu', 'czynnosc', 'stale', 'zgloszenie'];
  function daneRozdzialu(rodzic, osoby, czesciTekst, nowyId, uwagi) {
    const d = (rodzic && rodzic.dane) || {};
    const czesci = [].concat(osoby || []).filter(Boolean).map(osoba => {
      const dane = {};
      for (const p of POLA_CZESCI) if (d[p] !== undefined && d[p] !== null && d[p] !== '') dane[p] = Array.isArray(d[p]) ? d[p].slice() : d[p];
      const dopisek = String(((czesciTekst || {})[osoba]) || '').trim();
      if (dopisek) dane.opis = `${dane.opis ? `${dane.opis}\n` : ''}Twoja część: ${dopisek}`.slice(0, 4000);
      return { id: nowyId(), dane: Object.assign(dane, { wykonawca: osoba, nadrzedne: rodzic.id }) };
    });
    const rozdzielone = { podrzedne: czesci.map(c => c.id), wykonawcy: czesci.map(c => c.dane.wykonawca) };
    if (String(uwagi || '').trim()) rozdzielone.uwagi = String(uwagi).trim().slice(0, 2000);
    return { czesci, rozdzielone };
  }

  /* Maszyny pozycji checklisty: lista `maszyny` (kilka maszyn, 2026-10-26), inaczej jedna `maszyna` (bliźniak hala.py →
     maszyny_pozycji, hala.js → maszynyPozycji). skanyPozycji — które z nich już zeskanowano (krok postępu z polem `pozycja`). */
  const maszynyPozycji = p => (Array.isArray(p && p.maszyny) && p.maszyny.length ? p.maszyny.filter(x => typeof x === 'string' && x)
    : (p && typeof p.maszyna === 'string' && p.maszyna ? [p.maszyna] : []));
  const skanyPozycji = (d, id) => [...new Set([].concat((d && d.postep) || []).filter(e => e && e.pozycja === id && e.skan).map(e => String(e.skan).trim()))];

  /* D67: pozycje checklisty do karty — stan (wykonana / pominięta / po terminie / czeka), godzina, wymagania, wpis
     (kto, kiedy, notatka). Czysta funkcja (testy: reduktor-testy.js). */
  function pozycjeWiersza(d, teraz, H) {
    const godz = t => { const ms = Date.parse(t); if (isNaN(ms) || !H || !H.lokalny) return '';
      const l = H.lokalny(ms); return `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`; };
    const odbior = H && H.odbiorPozycji ? H.odbiorPozycji(d || {}).pozycje : {};
    const niew = new Set([].concat((d && d.niewykonane) || []));          // 1.33.0: zamknięte z tym, co jest — pozycja NIE jest zrobiona
    return [].concat((d && d.pozycje) || []).filter(p => p && p.id).map(p => {
      const wyk = (d.wykonane || {})[p.id], pom = (d.pominiete || {})[p.id];
      const maszyny = maszynyPozycji(p);
      const t = Date.parse(p.termin), o = Date.parse(p.od);
      // „przed” — pozycja ma godzinę „od” (2026-10-26) i ta jeszcze nie nadeszła: widać ją, nie da się jej odhaczyć.
      const stan = wyk ? 'wykonana' : pom ? 'pominieta' : niew.has(p.id) ? 'niewykonana' : (!isNaN(o) && o > teraz ? 'przed' : !isNaN(t) && t < teraz ? 'po-terminie' : 'czeka');
      return { id: p.id, nazwa: p.nazwa || '', opis: p.opis || '', godz: godz(p.termin), odGodz: godz(p.od), odMs: isNaN(o) ? null : o,
               terminMs: isNaN(t) ? null : t, czynnosc: p.czynnosc || null,
               maszyna: p.maszyna || null, maszyny, skany: skanyPozycji(d, p.id),
               wymagajZdjecia: p.wymagaj_zdjecia === true, wymagajNotatki: p.wymagaj_notatki === true, wymagajRcp: p.wymagaj_rcp === true,
               wymagajWz: p.wymagaj_wz === true,                              // 1.48.0: zdjęcie WZ albo numer WZ
               wymagajSkanu: (p.wymagaj_skanu === true && maszyny.length > 0) || p.czynnosc === 'obchod', stan, wpis: wyk || pom || null,
               // D87: kierownik zwrócił TĘ pozycję do poprawy (powód); null = nie zwrócona albo już poprawiona.
               zwrot: odbior[p.id] && odbior[p.id].zwrocona ? { uwagi: (odbior[p.id].zwrot || {}).uwagi || '', autor: (odbior[p.id].zwrot || {}).autor || null } : null };
    });
  }

  /* D56: maszyny zlecenia — lista `maszyny` (kilka maszyn), inaczej jedna `maszyna`. */
  const maszynyZlecenia = d => (Array.isArray(d && d.maszyny) && d.maszyny.length ? d.maszyny.map(String) : (d && d.maszyna ? [String(d.maszyna)] : []));
  /* Co już zrobione krok po kroku (lista `postep` obiektu): zdjęcia, notatka, zeskanowane maszyny. */
  function juzZrobione(d) {
    const p = [].concat((d && d.postep) || []).filter(e => e && typeof e === 'object');
    return { zdjecia: p.reduce((n, e) => n + [].concat(e.zdjecia || []).length, 0),
             notatka: p.some(e => String(e.uwagi || '').trim()), skany: [...new Set(p.map(e => e.skan).filter(Boolean).map(String))] };
  }

  /* Czego brakuje, żeby wysłać formularz (czysta funkcja, testy w reduktor-testy.js). rodzaj 'wykonane':
     zdjęcie, notatka i skan QR maszyny tylko, gdy kierownik ich wymaga — D56: zaliczone też wcześniejszym postępem
     (wymagania.juz) i dla każdej maszyny zlecenia (wymagania.maszyny); 'odrzucone': powód zawsze — kierownik musi
     wiedzieć, co dalej. 1.51.0 (właściciel 17.12): „Nie mogę” = rodzaj z listy (f.powodRodzaj) + opis, który coś mówi
     (Hala.bladPowoduNieMoge — ta sama reguła w hubie). */
  function brakuje(wymagania, f) {
    const w = wymagania || {}, tekst = String((f && f.tekst) || '').trim(), pliki = (f && f.pliki) || [];
    if (f && f.rodzaj === 'odrzucone') {
      if (!f.powodRodzaj) return ['rodzaju powodu'];
      return bladPowodu(f) ? ['opisu, co przeszkodziło'] : [];
    }
    const juz = w.juz || {};
    const lista = [];
    if (w.wymagajZdjecia && !pliki.length && !(juz.zdjecia > 0)) lista.push(w.zaladunek ? 'zdjęcia ładunku' : 'zdjęcia');
    // 1.52.0 (właściciel 18.12): dokument WZ — zdjęcie albo plik (PDF, skan…); sam numer nie wystarcza (bliźniak serwera:
    // Hala.bladWzPozycji / hala.py blad_wz_pozycji). Numer WZ zostaje polem nieobowiązkowym.
    // 1.53.0: w „Zrobione” zadania („Załaduj auto · transport wewnętrzny”) WZ ma osobną listę f.plikiWz (zdjęcie ładunku to f.pliki).
    if (w.wymagajWz && !((f && Array.isArray(f.plikiWz) ? f.plikiWz : pliki).length)) lista.push('zdjęcia albo pliku WZ');
    if (w.wymagajNotatki && !tekst && !juz.notatka) lista.push('notatki');
    if (w.wymagajSkanu) {
      const potrzebne = w.maszyny && w.maszyny.length ? w.maszyny : (w.maszyna ? [w.maszyna] : []);
      const mam = new Set([].concat(juz.skany || [], (f && f.skany) || [], f && f.skan ? [f.skan] : []));
      if (potrzebne.length ? potrzebne.some(m => !mam.has(m)) : !mam.size) lista.push('skanu QR maszyny');
    }
    return lista;
  }
  const numerWz = v => (global.Hala && global.Hala.numerWz ? global.Hala.numerWz(v)
    : (typeof v === 'string' ? v.split(/\s+/).filter(Boolean).join(' ').slice(0, 40) : ''));
  const tekstBraku = lista => (lista.length
    ? `Brakuje: ${lista.length > 1 ? `${lista.slice(0, -1).join(', ')} i ${lista[lista.length - 1]}` : lista[0]}` : '');
  /* 1.51.0: „Nie mogę” — rodzaje z kontraktu (stale.powody_nie_moge; bez niego lista z hala.js) i komunikat pod polem z podpowiedzią. */
  const powodyNieMoge = hala => ((hala && hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.powody_nie_moge)
    || (global.Hala && global.Hala.POWODY_NIE_MOGE) || []);
  /* Test nocny 20.12: przykład w „Nie mogę” zależny od działu — „brak folii stretch” to słowo Magazynu, lider produkcji widział go
     pod polem i w podpowiedzi. Hub ma swój (ogólny) tekst — ten sam komunikat, tylko przykład inny. */
  const PRZYKLAD_MAGAZYNU = 'brak folii stretch, czekam na dostawę';
  const przykladNieMoge = dzial => ({ magazyn: PRZYKLAD_MAGAZYNU, ur: 'brak części, czekam na dostawę',
    kj: 'brak wzorca, czekam na Kontrolę Jakości' })[dzial] || 'brak surowca, czekam na dostawę';
  const bladPowodu = f => {
    const b = global.Hala && global.Hala.bladPowoduNieMoge
      ? global.Hala.bladPowoduNieMoge(f.powodRodzaj, f.tekst, f.powody) : (String(f.tekst || '').trim() ? null : 'Napisz, co przeszkodziło.');
    return typeof b === 'string' ? b.replace(PRZYKLAD_MAGAZYNU, przykladNieMoge(f.dzial)) : b;
  };
  const komunikatBraku = (f, lista) => (f && f.rodzaj === 'odrzucone' && lista.length ? bladPowodu(f) : tekstBraku(lista));

  /* Tekst ze skanera → kod maszyny albo powód odmowy (czysta funkcja). Naklejka HALA:M:<kod>, zastany kod z pola
     'qr' maszyny (Hala.odczytajKod) albo kod wpisany ręcznie z naklejki („wt-01”, Hala.kodZeSkanu); inna maszyna,
     stanowisko czy identyfikator — odmowa z nazwą tego, co zeskanowano. */
  function skanMaszyny(tekst, maszyna, slowniki, odczytaj) {
    const H = global.Hala;
    const k = odczytaj(H && H.kodZeSkanu ? H.kodZeSkanu(tekst, slowniki) : tekst, slowniki);
    const nazwa = kod => ((((slowniki || {}).maszyny || {})[kod] || {}).nazwa || kod);
    const lista = [].concat(maszyna || []).map(String);              // D56: jedna maszyna albo kilka
    const ktore = lista.map(nazwa).join(', ');
    if (k.rodzaj === 'maszyny' && lista.includes(k.kod)) return { kod: k.kod };
    if (k.rodzaj === 'maszyny') return { blad: `To kod innej maszyny (${nazwa(k.kod)}). Zeskanuj naklejkę na: ${ktore}.` };
    return { blad: `To nie jest kod maszyny. Zeskanuj naklejkę QR albo wpisz kod z naklejki: ${ktore}.` };
  }

  /* D56: krok wykonania od razu (zdjęcie, notatka, skan) — bez „Zrobione”; kierownik widzi postęp na żywo. */
  const dopiszPostep = (hala, id, dane) => hala.zapisz('zlecenie.postep', id, dane);

  /* Początek bieżącej zmiany (ms); między zmianami — początek doby zakładu, żeby zlecenie z wczoraj bez terminu
     też było zaległe. */
  function poczatekZmiany(hala, H) {
    const z = hala.zmianaTeraz && hala.zmianaTeraz();
    const od = z ? Date.parse(z.od) : NaN;
    if (!isNaN(od)) return od;
    if (!H || !H.lokalny || !H.zLokalnego) return null;
    const l = H.lokalny(hala.teraz());
    return H.zLokalnego(l.rok, l.miesiac, l.dzien, 0, 0);
  }

  // D55: kierownicy widzą zlecenia osobiste całego działu (np. lider UR — zadania swoich mechaników).
  const ROLE_WIDZA_WSZYSTKO = ['kierownik', 'kierownik_ur', 'kierownik_kj', 'kierownik_mag', 'admin'];   // D92: + Lider Magazynu
  function dzisiaj(H, teraz) {
    if (!H || !H.lokalny) return null;
    const l = H.lokalny(teraz), d = n => String(n).padStart(2, '0');
    return `${l.rok}-${d(l.miesiac)}-${d(l.dzien)}`;
  }
  const kontekst = (hala, opcje) => Object.assign({ H: global.Hala, teraz: hala.teraz(), pracownicy: hala.pracownicy,
                                                    poczatekZmiany: poczatekZmiany(hala, global.Hala),
                                                    ja: hala.pracownik && hala.pracownik.id, slowniki: hala.slowniki,
                                                    dzien: dzisiaj(global.Hala, hala.teraz()), pracownik: hala.pracownik,
                                                    dzialyKontraktu: (((hala.kontrakt || {}).stale) || {}).dzialy || [],
                                                    zamkniecieMin: global.Hala && global.Hala.minutyPytaniaZamkniecia ? global.Hala.minutyPytaniaZamkniecia((hala.kontrakt || {}).stale) : undefined,
                                                    widziWszystkie: ((hala.pracownik && hala.pracownik.role) || []).some(r => ROLE_WIDZA_WSZYSTKO.includes(r)) }, opcje);

  /* Wiersze ekranu dla aplikacji (menu po skanie QR maszyny — HalaDzialania.menuMaszyny). */
  const wierszeDla = (hala, opcje) => wiersze(hala.obiekty('zlecenie'), kontekst(hala, Object.assign({}, opcje, { moje: null })));

  function doZrobienia(hala, opcje) {
    return wiersze(hala.obiekty('zlecenie'), kontekst(hala, opcje)).filter(w => w.doZrobienia).length;
  }

  /* Zaległe zlecenia działu (te same filtry co ekran Zleceń: dział, linia lidera), od najstarszego terminu.
     Niezależne od „Moje”: zaległe zlecenie działu jest sprawą każdego w dziale, dopóki ktoś go nie zrobi. */
  function zalegle(hala, opcje) {
    return wiersze(hala.obiekty('zlecenie'), kontekst(hala, Object.assign({}, opcje, { moje: null }))).filter(w => w.zalegle);
  }

  /* Czerwona karta na górze ekranu głównego aplikacji (Lider → Zmiana, UR → Awarie, KJ → Plan): №1 zaległych
     i „+N więcej”; dotknięcie → ekran Zleceń (otworz). Bez zaległych element jest pusty i ukryty — ekran
     wygląda jak wcześniej. Aplikacja wstawia pusty <div> na początek swojego ekranu i woła to po każdym rysowaniu. */
  function rysujZalegle(el, hala, opcje, otworz) {
    if (!el) return 0;
    const lista = zalegle(hala, opcje);
    el.hidden = !lista.length;
    if (!lista.length) { el.innerHTML = ''; return 0; }
    const z = lista[0];
    el.innerHTML = `<button type="button" class="hala-zalegle" aria-label="Zaległe zadania: ${lista.length}. Otwórz zadania">
      <span class="hala-zalegle-naglowek">${ikona('awaria', 16)}${lista.length > 1 ? 'Zaległe zadania' : 'Zaległe zadanie'} — zrób najpierw</span>
      <span class="hala-zalegle-pozycja">${numerZaleglego(0, lista.length) ? '<span class="hala-zlecenie-nr" aria-hidden="true">1</span>' : ''}<b>${esc(z.tytul)}</b></span>
      <span class="hala-zalegle-opis">${esc(z.zalegleOpis)}${z.wymagajZdjecia ? ' · zdjęcie' : ''}${z.wymagajNotatki ? ' · notatka' : ''}${z.wymagajSkanu ? ' · QR' : ''}</span>
      ${lista.length > 1 ? `<span class="hala-zalegle-wiecej">+${lista.length - 1} więcej${ikona('szewron-prawo', 16, 'po')}</span>` : `<span class="hala-zalegle-wiecej">Otwórz${ikona('szewron-prawo', 16, 'po')}</span>`}
    </button>`;
    el.firstElementChild.onclick = () => { if (otworz) otworz(z); };
    return lista.length;
  }

  // Stan ekranu na element: filtr „Moje”, otwarty formularz (id, rodzaj, tekst, zdjęcia, wymagania), osoba i OSTATNIE
  // opcje rysowania. Słuchacze kliknięć wiszą na elemencie od pierwszego rysowania — opcje biorą stąd, a nie z chwili
  // podłączenia: lider zmienia linię, a na wspólnym tablecie po liderze loguje się mistrz (inny dział) — ze starymi
  // opcjami „Zrobione” zamykało formularz od razu i przerysowywało listę poprzedniej linii albo działu.
  const stany = new WeakMap();
  const stan = el => { if (!stany.has(el)) stany.set(el, { moje: false, formularz: null, opcje: null, ja: undefined, info: null, notatka: null, poz: null, wiecej: null, rozw: new Set() }); return stany.get(el); };

  /* Zdarzenie z treści TEGO ekranu zleceń. UR i KJ rysują wszystkie ekrany w jednym elemencie (#ekran), więc nasi
     słuchacze zostają na nim także pod Awariami czy Przeglądami — tam chip „Moje” (data-filtr) przestawiał filtr zleceń
     i na chwilę rysował listę zleceń w miejscu awarii. */
  const zNaszejTresci = (ev, el) => {
    const k = ev.target && ev.target.closest ? ev.target.closest('.hala-zlecenia') : null;
    // 21.12: lista zadań może leżeć w innej liście ekranu (blok „Zadania na tę zmianę” na Pulpicie działu w #ekran UR/KJ, który
    // wcześniej rysował ekran Zadań) — zdarzenie należy tylko do elementu, którego bezpośrednim dzieckiem jest ta lista, inaczej
    // „Zrobione” obsłużyłyby dwa ekrany naraz.
    return !!k && (!el.contains || (el.contains(k) && (!k.parentNode || k.parentNode === el)));
  };

  /* R-4 (wybór właściciela 2026-12-07): numer kolejności przy zaległych dopiero od dwóch zleceń — przy jednym czerwona „1” obok licznika
     sekcji „1” wyglądała jak ta sama liczba dwa razy. Zwraca numer do pokazania (1, 2, 3…) albo 0 = bez numeru. */
  const numerZaleglego = (i, ile) => (ile > 1 ? i + 1 : 0);
  /* K-H4 (wybór właściciela 2026-12-07): liczba na filtrze („Wszystkie 6”, „Moje 4”) = tyle kart, ile lista pokaże pod tym filtrem.
     Jedno miejsce dzieli listę na sekcje ekranu i jedno je liczy — liczba nie rozjedzie się z tym, co widać. Kolejność zostaje:
     zaległe → pilne → najnowsze (wiersze()). */
  const sekcjeListy = lista => ({ zal: lista.filter(z => z.zalegle),
    doZ: lista.filter(z => z.doZrobienia && !z.zalegle).sort((a, b) => (a.przed ? 1 : 0) - (b.przed ? 1 : 0)),
    roz: lista.filter(z => z.rozdzielone),                     // D76: całość rozdzielona — postęp części, „Rozdziel” dokłada osoby
    wys: lista.filter(z => z.wyslane) });
  const ileKart = lista => { const g = sekcjeListy(lista); return g.zal.length + g.doZ.length + g.roz.length + g.wys.length; };
  /* K-H6 (wybór właściciela 2026-12-07): zielony pasek potwierdzenia nad listą („Odhaczone: …”, „Notatka zapisana…”) znika sam po 4 s —
     wcześniej zostawał przy następnych czynnościach, przesuwał listę i mówił o czymś, co dawno minęło. Komunikat, na który trzeba
     zareagować (błąd zapisu, „Najpierw dotknij…”, brak skanera), ustawia uwaga(s, tekst) i ten zostaje jak dotąd — do następnego komunikatu.
     Pasek zdejmujemy z ekranu bez przerysowania listy (nie zabiera przycisku spod palca ani kursora z pola). */
  const CZAS_INFO_MS = 4000;
  const uwaga = (s, tekst) => { s.info = tekst; s.infoZostaje = tekst; };
  function pilnujInfo(el, s, ustawZegar) {
    if (!s.info || s.infoZostaje === s.info) { s.infoOdlicza = null; return; }
    if (s.infoOdlicza === s.info) return;                       // ten sam pasek już odlicza — przerysowanie go nie przedłuża
    const tekst = s.info;
    s.infoOdlicza = tekst;
    const zegar = (ustawZegar || setTimeout)(() => {
      if (s.info !== tekst) return;                             // w międzyczasie przyszedł nowy komunikat — ma własne odliczanie
      s.info = null; s.infoOdlicza = null;
      const p = el && typeof el.querySelector === 'function' ? el.querySelector('.hala-zlecenia-info') : null;
      if (p) p.remove();
    }, CZAS_INFO_MS);
    if (zegar && typeof zegar.unref === 'function') zegar.unref();   // Node (testy): odliczanie nie trzyma procesu przy życiu
  }

  /* D55: „Zaznacz wyraźniej statusy wykonywania zadań” — pasek kroków Nowe → Przyjęte → Do odbioru → Odebrane
     (odebrane = kierownik odebrał wykonanie). „Nie mogę” i „po czasie” na czerwono.
     R-4 (2026-12-07): na liście stan mówi SAMA plakietka (słowo i kolor); pasek kroków jest o jedno dotknięcie dalej — po „Więcej”
     na karcie (akcjeKarty) i w oknie Historii (dotknięcie tytułu; dzialania.js → historia). Tak samo w Panelu. */
  // P16 (audyt Panelu 2026-12-10): kroki mówią słowami plakietek (etykietaStatusu, kontrakt) — „Nowe”, „Do odbioru” — a nie
  // „Zlecone”/„Zrobione”, które na liście nigdzie nie stoją. Stany i klasy bez zmian.
  const KROKI = ['Nowe', 'Przyjęte', 'Do odbioru', 'Odebrane'];
  /* przyjete (test nocny 20.12): false = nikt zadania nie przyjął (pole przyjal puste) — przy „Nie mogę” krok „Przyjęte” nie świeci
     jak zrobiony. Bez argumentu — jak dotąd. */
  function krokiStatusu(status, przyjete) {
    const nr = { nowe: 0, przepadlo: 0, przyjete: 1, wykonane: 2, odrzucone: 2, zamkniete: 3 }[status];
    if (nr === undefined) return '';
    const bezPrzyjecia = przyjete === false && status === 'odrzucone';
    return `<ol class="hala-kroki" aria-label="Postęp zadania">${KROKI.map((n, i) => {
      const odmowa = i === 2 && status === 'odrzucone';
      return `<li class="${i < nr && !(i === 1 && bezPrzyjecia) ? 'zrobiony' : i === nr ? 'teraz' : ''}${odmowa || (i === 0 && status === 'przepadlo') ? ' odmowa' : ''}">${odmowa ? 'Nie mogę' : n}</li>`;
    }).join('')}</ol>`;
  }
  // Słownik kolorów GK (właściciel 16.12): przyjęte = w toku (niebieski), do odbioru = czeka na decyzję (żółty), odebrane = zielony.
  const KLASA_STATUSU = { nowe: 'info', przyjete: 'info', wykonane: 'uwaga', odrzucone: 'alarm', przepadlo: 'alarm', zamkniete: 'ok' };

  /* Ikona liniowa z gk-ikony.js (STYL-GK §8) zamiast emoji; bez załadowanego pliku — nic (napis obok mówi to samo). */
  const ikona = (nazwa, rozmiar, klasa) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar || 18)
    ? `<span class="hala-ikona${klasa ? ' ' + klasa : ''}">${global.GKIkony.html(nazwa, rozmiar || 18)}</span>` : '');
  // Znaki statusu zostają w danych (✓ ✗ ▶ ⏳ — testy i reduktor je porównują), a na ekranie są ikonami liniowymi;
  // ○ i – to kropka/kreska statusu, zostają tekstem.
  const ZNAK_NA_IKONE = { '✓': 'haczyk', '✗': 'zamknij', '▶': 'odtworz', '⏳': 'klepsydra' };
  const znakHtml = (z, rozmiar) => (ZNAK_NA_IKONE[z] ? (ikona(ZNAK_NA_IKONE[z], rozmiar || 14) || esc(z)) : esc(z));

  const miniatury = ids => ids.map(id => `<img class="hala-zlecenie-foto" data-plik="${esc(id)}" alt="Zdjęcie" loading="lazy">`).join('');
  /* 1.52.0 (właściciel 18.12): plik WZ inny niż zdjęcie (PDF, skan, arkusz) — ikona dokumentu i nazwa; dotknięcie otwiera plik w nowej
     karcie (PDF) albo go pobiera (hub oddaje po bajtach pliku: obraz/PDF w karcie, reszta jako pobranie). Adres dostaje podpinajPliki. */
  const kafelekPliku = z => `<a class="hala-zlecenie-plik" data-plik-link="${esc(z.id)}" data-nazwa="${esc(z.nazwa || 'Plik')}" target="_blank" rel="noopener"
      title="Otwórz plik: ${esc(z.nazwa || 'Plik')}">${ikona('dokument', 18)}<span>${esc(z.nazwa || 'Plik')}</span></a>`;
  const plikiWpisu = w => [].concat((w && w.zalaczniki) || []).filter(z => z && typeof z.id === 'string');
  const zalacznikiFormularza = f => (f.pliki || []).filter(p => p.plik).map(p => ({ id: p.id, nazwa: p.nazwa || 'Plik', typ: p.typ || 'application/octet-stream' }));
  function podepnijPliki(el, hala) {
    for (const a of el.querySelectorAll('a[data-plik-link]')) {
      hala.adresPliku(a.dataset.plikLink).then(u => {
        if (!u) return;
        if (/^blob:/.test(u)) { a.href = u; a.setAttribute('download', a.dataset.nazwa || 'plik'); }
        else a.href = u + (u.includes('?') ? '&' : '?') + 'nazwa=' + encodeURIComponent(a.dataset.nazwa || 'plik');
      }).catch(() => {});
    }
  }

  /* Zdjęcia w formularzach (Zrobione / Nie mogę / pozycja) zapisują się do IndexedDB OD RAZU przy wyborze (hala.dodajPlik — zmniejszone do
     1280 px, D13), a formularz pamięta tylko ich id i adres podglądu (hala.adresPliku, zwalniany przez hala.js). Dzięki temu po powrocie z tła
     (system zabił kartę) niewysłane zdjęcia i tekst wracają (przywrocSzkice) zamiast przepadać. Brudnopis trzyma same id (nie dane zdjęć).
     zwolnij(f) = formularz zamknięty bez wysyłki albo po wysyłce: zdjęcia, których nie wskazuje żaden zapis w kolejce, znikają z telefonu
     (hala.usunPlik odmawia dla tych z zapisu w kolejce i wysłanych), szkic wypada z brudnopisu. opcje.szkic === false: nie ruszaj szkicu
     (inna osoba na tym samym telefonie). */
  const KLUCZ_SZKICU = { formularz: 'zlecenia.formularz', poz: 'zlecenia.pozycja' };
  const SZKIC_WAZNY_MS = 36 * 3600000;
  let ostatniaHala = null;
  const rodzajFormularza = f => (f && f.rodzaj !== undefined ? 'formularz' : 'poz');
  function zwolnij(f, opcje) {
    if (!f) return;
    const hala = ostatniaHala;
    for (const p of [].concat(f.pliki || [], f.plikiWz || [])) {
      if (p && p.id && hala && hala.usunPlik) { try { Promise.resolve(hala.usunPlik(p.id)).catch(() => {}); } catch (e) { /* bez usuwania */ } }
    }
    if (hala && hala.brudnopis && !(opcje && opcje.szkic === false)) { try { hala.brudnopis.usun(KLUCZ_SZKICU[rodzajFormularza(f)]); } catch (e) { /* bez szkicu */ } }
  }
  function zapiszSzkic(hala, f, odrazu) {
    if (!hala || !hala.brudnopis || !f) return Promise.resolve();
    const klucz = KLUCZ_SZKICU[rodzajFormularza(f)];
    try {
      if (!String(f.tekst || '').trim() && !(f.pliki || []).length && !(f.plikiWz || []).length && !((f.skany || []).length) && !String(f.numerWz || '').trim() && !f.powodRodzaj) return hala.brudnopis.usun(klucz);
      const d = { id: f.id, tekst: f.tekst || '', zdjecia: (f.pliki || []).filter(p => !p.plik).map(p => p.id), skan: f.skan || null, czas: Date.now() };
      const zal = zalacznikiFormularza(f);
      if (zal.length) d.zalaczniki = zal;                                     // 1.52.0: pliki WZ (nowy, nieobowiązkowy klucz szkicu)
      if (String(f.numerWz || '').trim()) d.numer_wz = f.numerWz;            // 1.48.0
      // 1.53.0: WZ w „Zrobione” zadania (transport wewnętrzny) — osobno od zdjęć ładunku (nowy, nieobowiązkowy klucz szkicu `wz`).
      if ((f.plikiWz || []).length) d.wz = { zdjecia: f.plikiWz.filter(p => !p.plik).map(p => p.id), zalaczniki: zalacznikiFormularza({ pliki: f.plikiWz }) };
      if (f.pilne) d.pilne = true;
      if (f.powodRodzaj) d.powod_rodzaj = f.powodRodzaj;                     // 1.51.0: rodzaj „Nie mogę”
      if (f.rodzaj !== undefined) { d.rodzaj = f.rodzaj; d.skany = f.skany || []; } else d.pozycja = f.pozycja;
      return hala.brudnopis.zapisz(klucz, d, odrazu ? { odrazu: true } : undefined);
    } catch (e) { return Promise.resolve(); }
  }
  /* Dodanie zdjęć wybranych w formularzu: po jednym (zmniejszanie jednego naraz — pamięć telefonu), każde od razu do IndexedDB i na listę
     podglądów. Limit MAKS_ZDJEC; nadmiar — komunikat. Błąd zapisu (brak miejsca, brak pamięci) — komunikat po polsku, dotychczasowe zostają. */
  function dodajZdjeciaDoFormularza(el, hala, rodzaj, f, wybrane, dowolny, pole) {
    // Wybory idą PO KOLEI (jeden łańcuch na formularz): drugi wybór w trakcie pierwszego liczył wolne miejsce od zera i przekraczał limit;
    // f.dodaje > 0 blokuje „Wyślij” — zdarzenie szło z tym, co już było (np. 1 z 3), a reszta po cichu znikała z telefonu
    // (zgłoszenie liderów 2026-11-25: zlecenie „wywala się” przy kończeniu z wieloma zdjęciami).
    f.dodaje = (f.dodaje || 0) + 1;
    rysuj(el, hala, stan(el).opcje);
    const praca = () => dodajZdjeciaPoKolei(el, hala, rodzaj, f, wybrane, dowolny, pole).catch(() => {}).then(() => {
      f.dodaje = Math.max(0, (f.dodaje || 1) - 1);
      if (stan(el)[rodzaj] === f) rysuj(el, hala, stan(el).opcje);
    });
    f.lancuch = (f.lancuch || Promise.resolve()).then(praca);
    return f.lancuch;
  }
  /* Jedno zdjęcie: zapis do IndexedDB + adres podglądu, ale najwyżej LIMIT_ZDJECIA.ms. IndexedDB po powrocie z tła potrafi nie odpowiedzieć
     (patrz adresPliku w hala.js) — bez limitu przycisk „Wyślij” / „Odhacz” zostawał wyłączony na stałe (f.dodaje), a jedynym wyjściem
     było „Anuluj” z utratą tekstu. Po limicie: komunikat, przyciski wracają; plik, który dojdzie spóźniony, jest sprzątany. */
  const LIMIT_ZDJECIA = { ms: 30000 };
  function dodajPlikZLimitem(hala, plik, opcjePliku) {
    const praca = (async () => { const id = await hala.dodajPlik(plik, opcjePliku); const url = await hala.adresPliku(id); return { id, url }; })();
    let minal = false;
    return new Promise((ok, nie) => {
      const t = setTimeout(() => { minal = true; nie(new Error('Zdjęcie nie zapisało się. Spróbuj jeszcze raz.')); }, LIMIT_ZDJECIA.ms);
      praca.then(w => { clearTimeout(t); if (minal) { if (hala.usunPlik) hala.usunPlik(w.id).catch(() => {}); } else ok(w); },
                 e => { clearTimeout(t); if (!minal) nie(e); });
    });
  }
  // pole — lista formularza, do której trafia plik: 'pliki' (domyślnie) albo 'plikiWz' (1.53.0: WZ w „Zrobione” zadania z transportem wewnętrznym).
  async function dodajZdjeciaPoKolei(el, hala, rodzaj, f, wybrane, dowolny, pole) {
    const lista = f[pole || 'pliki'] || (f[pole] = []);
    const wolne = Math.max(0, MAKS_ZDJEC - lista.length);
    const biore = wybrane.slice(0, wolne);
    f.blad = wybrane.length > biore.length ? `Limit to ${MAKS_ZDJEC} zdjęć — nadmiaru nie dodano.` : null;
    const H = global.Hala || {};
    for (const plik of biore) {
      try {
        // 1.52.0: „Dodaj plik” (WZ) — każdy plik; obraz zmniejszany jak zdjęcie, inny idzie w oryginale (bez płótna), najwyżej 15 MB.
        const obraz = !dowolny || (H.jestObrazem ? H.jestObrazem(plik.type) : /^image\//.test(plik.type || ''));
        // Rozmiar przed zapisem tylko dla pliku innego niż obraz — zdjęcie z aparatu (choćby 20 MB) i tak zmniejsza się w dodajPlik
        // (tam limit sprawdzany po zmniejszeniu), więc nie odrzucamy go tutaj (recenzja 18.12).
        if (dowolny && !obraz && H.MAKS_PLIKU_B && plik.size > H.MAKS_PLIKU_B) throw new Error(H.TEKST_ZA_DUZY_PLIK || 'Plik jest za duży.');
        const { id, url } = await dodajPlikZLimitem(hala, plik, dowolny ? { dowolny: true } : undefined);
        if (stan(el)[rodzaj] !== f) { if (hala.usunPlik) hala.usunPlik(id).catch(() => {}); return; }      // formularz zamknięty w trakcie
        lista.push(obraz ? { id, url } : { id, url, plik: true, nazwa: String(plik.name || 'Plik').slice(0, 120), typ: plik.type || 'application/octet-stream' });
        await zapiszSzkic(hala, f, true);
      } catch (e) { f.blad = (e && e.message) || 'Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.'; break; }
      rysuj(el, hala, stan(el).opcje);
    }
  }
  /* Po powrocie do aplikacji (nowa karta po zabiciu poprzedniej) odtwarza otwarty formularz: tekst, skany i zdjęcia z IndexedDB. Szkic
     starszy niż 36 h albo do zlecenia, którego już nie ma do zrobienia, jest sprzątany razem ze zdjęciami. Gdy lista zleceń jeszcze się nie
     wczytała — próbujemy przy następnym rysowaniu (nie kasujemy szkicu „na ślepo”). */
  async function przywrocSzkice(el, hala) {
    const s = stan(el);
    if (s.szkicWczytany || !hala.brudnopis || !hala.pracownik) return;
    if (!hala.obiekty('zlecenie').length) return;
    s.szkicWczytany = true;
    let zmiana = false;
    for (const rodzaj of ['formularz', 'poz']) {
      let d = null;
      try { d = await hala.brudnopis.odczytaj(KLUCZ_SZKICU[rodzaj]); } catch (e) { d = null; }
      // Pozycja otwarta z ekranu Zmiana (lider: Zmiana → pozycja → karta w Zleceniach) powstaje PUSTA, zanim szkic zdąży się wczytać —
      // zdjęcia z zabitej karty przepadały (iPhone, aparat). Pusta ta sama pozycja przyjmuje szkic; cokolwiek już wpisane zostaje.
      const pustaTa = () => rodzaj === 'poz' && !!s.poz && !!d && s.poz.id === d.id && s.poz.pozycja === d.pozycja
        && !s.poz.pliki.length && !s.poz.tekst && !s.poz.skan && !s.poz.numerWz && !s.poz.wysyla;
      if (!d || typeof d !== 'object' || (s[rodzaj] && !pustaTa())) continue;
      const ids = Array.isArray(d.zdjecia) ? d.zdjecia.filter(x => typeof x === 'string') : [];
      const idsPlikow = (Array.isArray(d.zalaczniki) ? d.zalaczniki.map(z => z && z.id).filter(x => typeof x === 'string') : [])
        .concat(d.wz && typeof d.wz === 'object' ? [].concat(d.wz.zdjecia || [], [].concat(d.wz.zalaczniki || []).map(z => z && z.id)).filter(x => typeof x === 'string') : []);
      const sprzatnij = () => { for (const id of ids.concat(idsPlikow)) if (hala.usunPlik) hala.usunPlik(id).catch(() => {}); try { hala.brudnopis.usun(KLUCZ_SZKICU[rodzaj]); } catch (e) { /* bez szkicu */ } };
      const opcje = s.opcje || {};
      const z = hala.obiekt('zlecenie', d.id);
      const w = z ? wiersze([z], kontekst(hala, Object.assign({}, opcje, { moje: null, zostaw: d.id })))[0] : null;
      const q = w && rodzaj === 'poz' ? w.pozycje.find(x => x.id === d.pozycja) : null;
      if (!w || !w.doZrobienia || !d.czas || Date.now() - d.czas > SZKIC_WAZNY_MS || (rodzaj === 'poz' && !q)) { sprzatnij(); continue; }
      const pliki = [];
      for (const id of ids.slice(0, MAKS_ZDJEC)) {
        try { const url = await hala.adresPliku(id); if (url && !/\/api\/v1\/pliki\//.test(url)) pliki.push({ id, url }); } catch (e) { /* zdjęcia już nie ma na telefonie */ }
      }
      // 1.52.0: pliki WZ ze szkicu (klucz `zalaczniki`, starszy szkic go nie ma).
      for (const z of (Array.isArray(d.zalaczniki) ? d.zalaczniki : []).slice(0, Math.max(0, MAKS_ZDJEC - pliki.length))) {
        if (!z || typeof z.id !== 'string') continue;
        try { const url = await hala.adresPliku(z.id); if (url && !/\/api\/v1\/pliki\//.test(url)) pliki.push({ id: z.id, url, plik: true, nazwa: String(z.nazwa || 'Plik'), typ: String(z.typ || '') }); } catch (e) { /* pliku już nie ma */ }
      }
      // 1.53.0: WZ „Zrobione” zadania z transportem wewnętrznym (klucz `wz`, starszy szkic go nie ma).
      const plikiWz = [];
      if (rodzaj === 'formularz' && d.wz && typeof d.wz === 'object') {
        for (const id of [].concat(d.wz.zdjecia || []).filter(x => typeof x === 'string').slice(0, MAKS_ZDJEC)) {
          try { const url = await hala.adresPliku(id); if (url && !/\/api\/v1\/pliki\//.test(url)) plikiWz.push({ id, url }); } catch (e) { /* zdjęcia już nie ma */ }
        }
        for (const z of [].concat(d.wz.zalaczniki || []).slice(0, Math.max(0, MAKS_ZDJEC - plikiWz.length))) {
          if (!z || typeof z.id !== 'string') continue;
          try { const url = await hala.adresPliku(z.id); if (url && !/\/api\/v1\/pliki\//.test(url)) plikiWz.push({ id: z.id, url, plik: true, nazwa: String(z.nazwa || 'Plik'), typ: String(z.typ || '') }); } catch (e) { /* pliku już nie ma */ }
        }
      }
      if (s[rodzaj] && !pustaTa()) continue;
      s[rodzaj] = rodzaj === 'formularz'
        ? { id: d.id, rodzaj: d.rodzaj === 'odrzucone' ? 'odrzucone' : 'wykonane', tekst: String(d.tekst || ''), pliki, plikiWz,
            numerWz: typeof d.numer_wz === 'string' ? d.numer_wz : '', blad: null, skan: d.skan || null,
            powodRodzaj: typeof d.powod_rodzaj === 'string' ? d.powod_rodzaj : '', powody: powodyNieMoge(hala), dzial: w.dzial || null,
            pilne: !!d.pilne, skany: Array.isArray(d.skany) ? d.skany : [], wymagania: wymaganiaZ(w, hala), checklista: !!(w.pozycje && w.pozycje.length) }
        : { id: d.id, pozycja: d.pozycja, tekst: String(d.tekst || ''), pliki, skan: d.skan || null, pilne: !!d.pilne, blad: null, wysyla: false, pracownicy: hala.pracownicy,
            numerWz: typeof d.numer_wz === 'string' ? d.numer_wz : '', wymagania: wymaganiaPozycji(q, w, hala.slowniki) };
      zmiana = true;
    }
    if (zmiana) rysuj(el, hala, s.opcje);
  }

  /* „Pilne — powiadom kierownika” (właściciel 2026-11-25): zaznaczone razem ze „Zrobione” wysyła push do kierownika zakładu i Menedżera
     (hub liczy adresatów po roli, autor sam sobie nie dzwoni) i zostawia wpis w Panelu. Tylko informacja — bez potwierdzania. */
  function polePilne(f) {
    return `<label class="hala-zlecenie-pilne"><input type="checkbox" data-pilne ${f.pilne ? 'checked' : ''}>
      <span><b>${ikona('ostrzezenie', 16)} Pilne — powiadom kierownika</b><span class="slaby">Kierownik zakładu i Menedżer dostaną powiadomienie z Twoją notatką i zdjęciami.</span></span></label>`;
  }

  /* Przegląd 18.12 #7: „Załaduj auto” — etykieta zdjęcia ładunku zachowuje się jak etykieta WZ obok (poleWzFormularza): ikona przed
     napisem i „(jest)” po dodaniu zdjęcia, zamiast „(wymagane)” do końca. */
  function etykietaZdjeciaLadunku(w, f, juz) {
    const jest = !!((f.pliki || []).length || juz.zdjecia);
    return `${ikona('aparat', 16)}Zdjęcie ładunku <span class="slaby" data-zdjecie-napis>(${jest ? 'jest' : w.wymagajZdjecia ? 'wymagane' : 'można pominąć'})</span>`;
  }

  /* 21.12 (dzień testów): w „Zrobione” napis przy Zdjęciu i Notatce przestaje mówić „(wymagane)”, gdy już są — „(jest)”, jak Zdjęcie ładunku
     i WZ obok (etykietaZdjeciaLadunku, poleWzFormularza) i jak ✓ na plakietce wymagań. Notatka zmienia się na żywo (odswiezBlokade). */
  const napisPola = (wymagane, jest) => (jest ? 'jest' : wymagane ? 'wymagane' : 'można pominąć');
  const polePrzyFormularzu = (kod, wymagane, jest, nazwa) =>
    `${nazwa} <span class="slaby" data-napis-pola="${kod}" data-wymagane="${wymagane ? 1 : 0}">(${napisPola(wymagane, jest)})</span>`;

  function formularz(f) {
    const zrobione = f.rodzaj === 'wykonane';
    const brak = brakuje(f.wymagania, f);
    const pole = (wymagane, nazwa) => `${nazwa} <span class="slaby">(${wymagane ? 'wymagane' : 'można pominąć'})</span>`;
    const w = f.wymagania, juz = w.juz || {};
    const zal = wymogiZaliczone(juz, f);
    const zeskanowane = new Set([].concat(juz.skany || [], f.skany || []));
    const doSkanu = (w.maszyny || []).filter(m => !zeskanowane.has(m));
    return `<div class="hala-zlecenie-formularz">
      ${zrobione && w.wymagajSkanu ? `<div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${pole(!!doSkanu.length, 'Skan QR maszyny')}</span>
        <p class="hala-zlecenie-skan">${(w.maszyny || []).map(m => `<span class="hala-krok-wymogu ${zeskanowane.has(m) ? 'ok' : ''}">${zeskanowane.has(m) ? znakHtml('✓') : '○'} ${esc((w.nazwy || {})[m] || m)}</span>`).join(' ')}</p>
        ${doSkanu.length ? `<button type="button" class="hala-zlecenie-zdjecie brak" data-akcja="skanuj">${ikona('skan', 16)}Zeskanuj QR: ${esc(doSkanu.map(m => (w.nazwy || {})[m] || m).join(', '))}</button>` : ''}</div>` : ''}
      ${zrobione ? `<div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${w.zaladunek ? etykietaZdjeciaLadunku(w, f, juz) : polePrzyFormularzu('zdjecie', w.wymagajZdjecia, zal.zdjecie, 'Zdjęcie')}${juz.zdjecia ? ` <span class="slaby">— już ${juz.zdjecia} w postępie</span>` : ''}</span>
        <div class="hala-zlecenie-miniatury">${f.pliki.map((p, i) => `<span class="hala-zlecenie-miniatura"><img src="${esc(p.url)}" alt="Zdjęcie ${i + 1}">
            <button type="button" data-akcja="usun-zdjecie" data-nr="${i}" aria-label="Usuń zdjęcie ${i + 1}">${ikona('zamknij', 16)}</button></span>`).join('')}
          ${f.pliki.length < MAKS_ZDJEC ? `<label class="hala-zlecenie-zdjecie ${w.wymagajZdjecia && !f.pliki.length && !juz.zdjecia ? 'brak' : ''}">${ikona('aparat')}${f.pliki.length ? 'Jeszcze jedno' : 'Dodaj zdjęcie'}
            <input type="file" accept="image/*" capture="environment" multiple data-zdjecie hidden></label>` : ''}</div>${f.dodaje ? '<p class="slaby" role="status">Dodaję zdjęcia…</p>' : ''}</div>` : ''}
      ${zrobione && w.wymagajWz ? poleWzFormularza(f) : ''}
      ${zrobione ? '' : `<label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Co przeszkodziło?</span>
        <select data-powod-rodzaj><option value="" ${f.powodRodzaj ? '' : 'selected'}>— wybierz z listy —</option>${(f.powody || []).map(p =>
          `<option value="${esc(p.kod)}" ${p.kod === f.powodRodzaj ? 'selected' : ''}>${esc(p.nazwa)}</option>`).join('')}</select></label>`}
      <label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${zrobione ? polePrzyFormularzu('notatka', w.wymagajNotatki, zal.notatka, 'Notatka') : 'Opisz krótko (kierownik to zobaczy)'}</span>
        <textarea data-pole rows="3" maxlength="2000" placeholder="${zrobione ? 'Co zrobione, co zauważone' : esc('np. ' + przykladNieMoge(f.dzial))}">${esc(f.tekst)}</textarea></label>
      ${zrobione && !f.checklista ? polePilne(f) : ''}
      <p class="hala-zlecenie-brakuje" data-brakuje ${brak.length ? '' : 'hidden'}>${esc(komunikatBraku(f, brak))}</p>
      <p class="hala-zlecenie-blad" ${f.blad ? '' : 'hidden'}>${esc(f.blad || '')}</p>
      <div class="hala-zlecenie-akcje">
        <button type="button" data-akcja="anuluj-formularz">Anuluj</button>
        <button type="button" class="${zrobione ? 'zielony' : 'czerwony'}" data-akcja="wyslij" ${brak.length || f.wysyla || f.dodaje ? 'disabled' : ''}>${ikona('haczyk', 16)}${zrobione ? 'Wyślij: zrobione' : 'Wyślij: nie mogę'}</button>
      </div></div>`;
  }

  /* 1.53.0 (właściciel 18.12): „Załaduj auto — Trasa nr … · transport wewnętrzny” — w „Zrobione” obok zdjęcia ładunku osobne pole WZ:
     zdjęcie albo plik (PDF, skan) obowiązkowo, numer nieobowiązkowy (jak pozycja „Dokument WZ” i „+ WZ” Spedytora). Zwykła trasa — bez
     tego pola (wymagania.wymagajWz tylko przy zadaniu z `wymagaj_wz`). */
  function poleWzFormularza(f) {
    const lista = f.plikiWz || [];
    const brakWz = !lista.length;
    return `<div class="hala-zlecenie-pole" data-wz-formularz>
        <span class="hala-zlecenie-etykieta">${ikona('dokument', 16)}WZ — zdjęcie lub plik <span class="slaby" data-wz-napis>(${brakWz ? 'wymagane' : 'jest'})</span></span>
        <div class="hala-zlecenie-miniatury">${lista.map((p, i) => `<span class="hala-zlecenie-miniatura${p.plik ? ' plik' : ''}"${p.plik ? ` title="${esc(p.nazwa || 'Plik')}"` : ''}>${p.plik
            ? `${ikona('dokument', 24)}<span>${esc(p.nazwa || 'Plik')}</span>` : `<img src="${esc(p.url)}" alt="WZ ${i + 1}">`}
            <button type="button" data-akcja="usun-wz" data-nr="${i}" aria-label="Usuń WZ ${i + 1}">${ikona('zamknij', 16)}</button></span>`).join('')}
          ${lista.length < MAKS_ZDJEC ? `<label class="hala-zlecenie-zdjecie ${brakWz ? 'brak' : ''}">${ikona('aparat')}Zdjęcie WZ
            <input type="file" accept="image/*" capture="environment" multiple data-wz-zdjecie hidden></label>
          <label class="hala-zlecenie-zdjecie ${brakWz ? 'brak' : ''}">${ikona('dokument')}Dodaj plik (PDF, skan)
            <input type="file" data-wz-plik hidden></label>` : ''}</div></div>
      <label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Numer WZ <span class="slaby">(nieobowiązkowy)</span></span>
        <input type="text" data-wz-numer maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="np. WZ 1531/12/2026" value="${esc(f.numerWz || '')}"></label>`;
  }

  /* Po wpisaniu znaku tylko przycisk i napis „Brakuje” — pełne przerysowanie zabrałoby kursor i klawiaturę. */
  function odswiezBlokade(el, f) {
    const brak = brakuje(f.wymagania, f);
    const b = el.querySelector('.hala-zlecenie-formularz [data-akcja="wyslij"]');
    const p = el.querySelector('.hala-zlecenie-formularz [data-brakuje]');
    if (b) b.disabled = !!brak.length || !!f.wysyla || !!f.dodaje;
    if (p) { p.textContent = komunikatBraku(f, brak); p.hidden = !brak.length; }
    // 21.12: plakietki wymagań na karcie idą za formularzem (wpisana notatka — ✓ od razu, bez przerysowania karty).
    const zalF = wymogiZaliczone(f.wymagania && f.wymagania.juz, f);
    // 21.12: „(wymagane)” → „(jest)” przy Notatce i Zdjęciu, gdy już są (bez przerysowania — kursor w notatce zostaje).
    for (const n of el.querySelectorAll('.hala-zlecenie-formularz [data-napis-pola]')) {
      const t = `(${napisPola(n.dataset.wymagane === '1', !!zalF[n.dataset.napisPola])})`;
      if (n.textContent !== t) n.textContent = t;
    }
    const karta = b && b.closest ? b.closest('.hala-zlecenie') : null;
    if (karta) {
      const zal = zalF;
      for (const k of karta.querySelectorAll('[data-wymog]')) {
        const ok = !!zal[k.dataset.wymog];
        if (k.classList.contains('ok') === ok) continue;
        k.classList.toggle('ok', ok);
        const znak = k.querySelector('[data-znak]');
        if (znak) znak.innerHTML = ok ? znakHtml('✓') : '○';
      }
    }
  }

  /* „🧰 Odłóż narzędzia”: mistrz i — od R10 (właściciel 2026-11-09, D80) — kierownik zakładu; hub (kontrakt:
     narzedzia.odlozone.role) od początku dopuszczał obie role, ekran dawał przycisk tylko mistrzowi. Role z kontraktu
     (bez niego te same dwie), żeby ekran i hub nie rozjechały się znowu. */
  function mozeOdlozycNarzedzia(hala) {
    const role = (hala && hala.pracownik && hala.pracownik.role) || [];
    const spec = hala && hala.kontrakt && hala.kontrakt.zdarzenia && hala.kontrakt.zdarzenia['narzedzia.odlozone'];
    const dozwolone = (spec && spec.role) || ['mistrz', 'kierownik'];
    return role.some(r => dozwolone.includes(r));
  }

  /* Akcje karty zlecenia „do zrobienia” (bez checklisty). Audyt 2026-11-09: kierownik działu dostawał naraz 7 przycisków
     (zdjęcie, notatka, Przekaż, Rozdziel, Przyjmuję, Zrobione, Nie mogę), a pasek stanu wyglądał jak kolejne cztery. Teraz:
       - jedna GŁÓWNA czynność wynikająca ze stanu i roli (nowe zlecenie dla zwykłej osoby — „Przyjmuję”, przyjęte — „Zrobione”,
         „do rozdzielenia” dla kierownika działu — „Przekaż”), obok niej tylko to, co wybiera się równie często;
       K-H3-bis (właściciel 2026-12-07): przyjęcie na karcie zlecenia i checklisty to „Przyjmuję” (wraca słowo sprzed K-H3) — jak duże
       „Przyjmuję zlecenia” na ekranie Moja zmiana; zdarzenie zlecenie.przyjete bez zmian.
       - reszta pod „Więcej”: kroki postępu (skan, zdjęcie, notatka) i rzadkie czynności. Żadna funkcja nie znika,
         uprawnienia (z.dzialania) bez zmian — przycisk dalej pojawia się tylko tam, gdzie serwer go przyjmie. */
  /* 1.47.0 (właściciel 2026-12-15): zadanie z odległym terminem i „Codzienną notatką z postępu”. Plakietki z Hala.plakietkiCodzienne
     (te same co w Panelu), „Dodaj postęp” na wierzchu karty — to zwykły krok postępu (zlecenie.postep: notatka, zdjęcie osobnym krokiem),
     wpis widać w historii zadania z datą i osobą. Brak postępu dziś — żółta plakietka, nie alarm. */
  function plakietkiCodziennie(z) {
    const H = global.Hala;
    return (H && H.plakietkiCodzienne ? H.plakietkiCodzienne(z.codziennie) : []).map(p =>
      `<span class="znacznik ${p.klasa}" title="${esc(p.title)}">${ikona(p.ikona, 14)}${esc(p.tekst)}</span>`).join('');
  }
  function przyciskPostepuDnia(z) {
    return z.codziennie && z.codziennie.postep && z.codziennie.otwarte
      ? [`<button type="button" data-akcja="postep-dzis">${ikona('notatka', 18)}Dodaj postęp</button>`] : [];
  }
  function formularzPostepuDnia(s) {
    return `<div class="hala-zlecenie-formularz hala-postep-dnia">
          <label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Postęp na dziś — co zrobione (kierownik zobaczy od razu)</span>
            <textarea data-postep-pole rows="3" maxlength="2000" placeholder="Np. zrobione 3 z 8 pras, jutro linia 2">${esc(s.notatka.tekst)}</textarea></label>
          <div class="hala-zlecenie-akcje"><label class="hala-przycisk-pliku">${ikona('aparat', 18)}Dodaj zdjęcie<input type="file" accept="image/*" capture="environment" multiple data-postep-zdjecie hidden></label>
            <button type="button" data-akcja="postep-notatka-anuluj">Anuluj</button>
            <button type="button" class="glowny" data-akcja="postep-notatka-zapisz">Zapisz postęp</button></div></div>`;
  }

  function akcjeKarty(z, s) {
    const przyc = (akcja, napis, klasa) => `<button type="button"${klasa ? ` class="${klasa}"` : ''} data-akcja="${akcja}">${napis}</button>`;
    const nowe = z.status === 'nowe' && !z.poCzasie;
    const doRozdzielenia = z.doKierownika && z.dzialania.przekaz && nowe;     // „Przekaż”/„Rozdziel” to dla niego następny krok
    // §1d (właściciel 16.12): czynność wiersza ma obrys (.odbierz), nie pomarańcz — pomarańczowy jest jeden na ekran.
    // 1.51.0 (właściciel 17.12): zwykłe zadanie bez „Przyjmuję” — „Zrobione” jest od razu główną czynnością (zielony jak przy przyjętym).
    // Zadanie zmianowe (`wazne_do`) ma „Przyjmuję” jak dotąd. Hub dalej przyjmuje zlecenie.przyjete (stare telefony i ich kolejki).
    const biore = z.zmianowe ? przyc('przyjmij', 'Przyjmuję', doRozdzielenia ? '' : 'odbierz') : '';
    const zrobione = przyc('wykonane', 'Zrobione', nowe && z.zmianowe ? '' : 'zielony');
    const nieMoge = przyc('nie-moge', 'Nie mogę');
    const przekaz = z.dzialania.przekaz ? przyc('przekaz', 'Przekaż', doRozdzielenia ? 'odbierz' : '') : '';
    const rozdziel = z.dzialania.rozdziel ? przyc('rozdziel', 'Rozdziel') : '';
    const widoczne = (doRozdzielenia ? [przekaz, rozdziel] : nowe ? [biore, zrobione, nieMoge] : [zrobione, nieMoge]).filter(Boolean).concat(przyciskPostepuDnia(z));
    const ukryte = [].concat(doRozdzielenia ? [biore, zrobione, nieMoge] : [przekaz, rozdziel],
      global.HalaSkaner && z.maszyny.length ? [przyc('postep-skan', `Skanuj ${z.maszyny.length > 1 ? 'maszyny' : 'maszynę'}`)] : [],
      [`<label class="hala-przycisk-pliku">${ikona('aparat', 18)}Dodaj zdjęcie<input type="file" accept="image/*" capture="environment" multiple data-postep-zdjecie hidden></label>`,
       przyc('postep-notatka', 'Notatka')]).filter(Boolean);
    const otwarte = s.wiecej === z.id || (s.notatka && s.notatka.id === z.id && !s.notatka.dzis);   // „Dodaj postęp” — bez rozwijania „Więcej”
    return `${s.notatka && s.notatka.id === z.id && s.notatka.dzis ? formularzPostepuDnia(s) : s.notatka && s.notatka.id === z.id ? `<div class="hala-zlecenie-formularz">
          <label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Notatka do postępu (kierownik zobaczy od razu)</span>
            <textarea data-postep-pole rows="2" maxlength="2000" placeholder="Co już zrobione">${esc(s.notatka.tekst)}</textarea></label>
          <div class="hala-zlecenie-akcje"><button type="button" data-akcja="postep-notatka-anuluj">Anuluj</button>
            <button type="button" class="glowny" data-akcja="postep-notatka-zapisz">Zapisz notatkę</button></div></div>` : ''}
        <div class="hala-zlecenie-akcje">${widoczne.join('')}
          <button type="button" class="hala-wiecej" data-akcja="wiecej" aria-expanded="${!!otwarte}">Więcej${ikona(otwarte ? 'szewron-gora' : 'szewron-dol', 16, 'po')}</button></div>
        ${otwarte ? `<div class="hala-zlecenie-wiecej-menu">${krokiStatusu(z.status, z.przyjete)}${ukryte.join('')}</div>` : ''}`;
  }

  /* Wybór plików z aparatu / galerii (trzy pola: formularz, pozycja checklisty, krok postępu). Wołane z pola BEZPOŚREDNIO (podpięte po
     każdym rysowaniu) — przerysowanie ekranu przy otwartym aparacie podmienia <input>, a „change” z odpiętego pola nie dochodzi do
     rodzica (delegowany nasłuch), więc zdjęcie znikało bez śladu — i z rodzica jako zapas (ev.halaWybor chroni przed podwójną obsługą). */
  function wyborPlikow(ev, el, hala) {
    const s = stan(el), t = ev.target;
    if (!t || !t.matches) return null;
    if (t.matches('[data-postep-zdjecie]')) {
      // D56: zdjęcie krokiem postępu — od razu do kierownika, bez „Zrobione”.
      const art = t.closest('[data-id]');
      const pliki = Array.from(t.files || []).slice(0, MAKS_ZDJEC);
      t.value = '';
      if (!art || !pliki.length) return null;
      const o = s.opcje || {};
      // Jak w formularzu: kolejne wybory idą PO KOLEI (jeden łańcuch na ekran), nie równolegle.
      const praca = async () => {
        try {
          const ids = [];
          for (const p of pliki) ids.push((await dodajPlikZLimitem(hala, p)).id);
          await dopiszPostep(hala, art.dataset.id, { zdjecia: ids });
          s.info = `Dodano ${ids.length === 1 ? 'zdjęcie' : `${ids.length} zdjęcia`} — kierownik już je widzi`;
        } catch (e) { uwaga(s, (e && e.message) || 'Nie udało się dodać zdjęcia. Spróbuj jeszcze raz.'); }
        rysuj(el, hala, o);
      };
      s.lancuchPostepu = (s.lancuchPostepu || Promise.resolve()).then(praca, praca);
      return s.lancuchPostepu;
    }
    if (t.matches('[data-pozycja-zdjecie]') && s.poz) {
      const wybrane = Array.from(t.files || []);
      t.value = '';
      return dodajZdjeciaDoFormularza(el, hala, 'poz', s.poz, wybrane);
    }
    if (t.matches('[data-pozycja-plik]') && s.poz) {             // 1.52.0: plik WZ dowolnego typu (PDF, skan, arkusz…)
      const wybrane = Array.from(t.files || []);
      t.value = '';
      return dodajZdjeciaDoFormularza(el, hala, 'poz', s.poz, wybrane, true);
    }
    if ((t.matches('[data-wz-zdjecie]') || t.matches('[data-wz-plik]')) && s.formularz) {      // 1.53.0: WZ w „Zrobione” (transport wewnętrzny)
      const wybrane = Array.from(t.files || []);
      const dowolny = t.matches('[data-wz-plik]');
      t.value = '';
      return dodajZdjeciaDoFormularza(el, hala, 'formularz', s.formularz, wybrane, dowolny, 'plikiWz');
    }
    if (!t.matches('[data-zdjecie]') || !s.formularz) return null;
    // Zdjęcie od razu do IndexedDB (zmniejszone) — po powrocie z tła formularz je odtworzy (przywrocSzkice).
    const wybrane = Array.from(t.files || []);
    t.value = '';
    return dodajZdjeciaDoFormularza(el, hala, 'formularz', s.formularz, wybrane);
  }
  function podepnijPolaPlikow(el, hala) {
    if (!el.querySelectorAll) return;
    for (const inp of el.querySelectorAll('input[data-zdjecie], input[data-pozycja-zdjecie], input[data-pozycja-plik], input[data-postep-zdjecie], input[data-wz-zdjecie], input[data-wz-plik]')) {
      inp.addEventListener('change', ev => { ev.halaWybor = true; return wyborPlikow(ev, el, hala); });
    }
  }

  /* Nagłówek listy zadań (przegląd 18.12 #9). UR, KJ i Produkcja dostają zadania tylko od kierownika — „Zadania od kierownika” jak dotąd.
     Magazyn dostaje też „Załaduj auto” zakładane automatycznie z GK Strefa Płyt — tam nagłówek neutralny „Zadania” (tak samo, gdy
     na liście innego działu jest zadanie z GK Strefa Płyt). opcje.naglowek — ekran podał własny. Czysta funkcja. */
  function naglowekListy(opcje, lista) {
    if (opcje && opcje.naglowek) return opcje.naglowek;
    const zeStrefy = (lista || []).some(z => z && z.spedycja);
    return (opcje && opcje.dzial === 'magazyn') || zeStrefy ? 'Zadania' : 'Zadania od kierownika';
  }

  /* „Zadania na tę zmianę” na Pulpicie działu (właściciel 21.12: Magazyn, Lider, UR, KJ — jak na Pulpicie Zakładu). Ta sama reguła co
     PanelWidok.zleceniaNaZmiane (panel/web/widok.js): zlecone na bieżącą zmianę, zadanie zmianowe kończące się w tej zmianie, plan albo termin
     dziś, otwarte z terminem do końca JUTRA (np. „Załaduj auto” na jutro rano) i zaległe nieodebrane. Zadania cykliczne (z pozycjami) — nie,
     są w karcie zadania cyklicznego. Czysta funkcja na obiekcie zlecenia; `zmiana` — hala.zmianaTeraz() (zmiana działu osoby). */
  const OTWARTE_NA_ZMIANE = new Set(['nowe', 'przyjete', 'rozdzielone']), DO_ODBIORU_NA_ZMIANE = new Set(['wykonane', 'odrzucone']);
  function naTeZmiane(z, { teraz, H, zmiana }) {
    if (!z || !H || !H.lokalny || !H.zLokalnego) return false;
    const d = z.dane || {};
    if (Array.isArray(d.pozycje) && d.pozycje.length) return false;
    const ms = x => { const t = Date.parse(x); return isNaN(t) ? null : t; };
    const zmOd = zmiana ? ms(zmiana.od) : null, zmDo = zmiana ? ms(zmiana.do) : null;
    const l = H.lokalny(zmOd !== null ? zmOd : teraz);
    const dzienOd = H.zLokalnego(l.rok, l.miesiac, l.dzien, 0, 0), dzienDo = H.zLokalnego(l.rok, l.miesiac, l.dzien + 1, 0, 0);
    const jutroDo = H.zLokalnego(l.rok, l.miesiac, l.dzien + 2, 0, 0);
    const wDobie = t => t !== null && t >= dzienOd && t < dzienDo;
    const plan = ms(d.zaplanowane_na), termin = ms(d.termin), wazne = ms(d.wazne_do);
    const otwarte = OTWARTE_NA_ZMIANE.has(z.status);
    if (zmOd !== null && zmDo !== null) {
      if (d.zmiana && String(d.zmiana) === String(zmiana.nr)) {
        const kiedy = [plan, ms(d.czas_zlecenia), ms(d.czas_zaplanowania), ms(z.zmieniono)].find(x => x !== null);
        if (kiedy !== undefined && kiedy >= zmOd - 60000 && kiedy < zmDo) return true;
      } else if (wazne !== null && wazne > zmOd && wazne <= zmDo + 60000) return true;
    }
    if (z.status === 'zaplanowane' && wDobie(plan)) return true;
    if (!d.zmiana && wazne === null) {
      if (wDobie(plan) || wDobie(termin)) return true;
      if (otwarte && termin !== null && termin >= dzienDo && termin < jutroDo) return true;
    }
    if (otwarte || z.status === 'zaplanowane' || DO_ODBIORU_NA_ZMIANE.has(z.status)) return termin !== null ? termin < dzienOd : (plan !== null && plan < dzienOd);
    return false;
  }

  function rysuj(el, hala, opcje) {
    const s = stan(el);
    const naPulpicie = !!(opcje && opcje.naPulpicie);
    if (naPulpicie) s.moje = false;
    s.opcje = opcje;
    ostatniaHala = hala;
    const ja = hala.pracownik && hala.pracownik.id;
    // Inna osoba na tym samym urządzeniu: nie dostaje cudzego filtra „Moje” ani cudzego otwartego formularza.
    if (s.ja !== ja) { zwolnij(s.formularz, { szkic: false }); s.formularz = null; s.moje = false; s.ja = ja; s.szkicWczytany = false; }
    if (!s.szkicWczytany && ja) przywrocSzkice(el, hala).catch(() => {});
    let lista = wiersze(hala.obiekty('zlecenie'), kontekst(hala, Object.assign({}, opcje, { moje: s.moje ? ja : null,
                                                                                    zostaw: s.formularz ? s.formularz.id : null })));
    if (naPulpicie) {
      const ctx = { teraz: hala.teraz(), H: global.Hala, zmiana: hala.zmianaTeraz ? hala.zmianaTeraz() : null };
      const ids = new Set(hala.obiekty('zlecenie').filter(z => naTeZmiane(z, ctx)).map(z => z.id));
      lista = lista.filter(z => ids.has(z.id) || (s.formularz && z.id === s.formularz.id));
      // Pusty blok znika z Pulpitu (jak na Pulpicie Zakładu); formularz otwarty w nim zostaje do końca.
      el.hidden = !lista.length;
      if (!lista.length) { if (s.formularz) { zwolnij(s.formularz); s.formularz = null; } el.innerHTML = ''; return; }
    }
    // Formularz do zlecenia, które zniknęło (np. kierownik je anulował) — zamykamy.
    if (s.formularz && !lista.some(z => z.id === s.formularz.id && z.doZrobienia)) { zwolnij(s.formularz); s.formularz = null; }
    const maszyny = (hala.slowniki && hala.slowniki.maszyny) || {};
    const wiersz = (z, nr) => `
      <article class="hala-zlecenie status-${esc(z.status)} ${z.pilne ? 'pilne' : ''} ${z.poTerminie ? 'po-terminie' : ''} ${z.zalegle ? 'zalegle' : ''} ${z.wyslane ? 'wyslane' : ''}" data-id="${esc(z.id)}">
        <div class="hala-zlecenie-gora">${nr ? `<span class="hala-zlecenie-nr" aria-label="Kolejność ${nr}">${nr}</span>` : ''}<button type="button" class="hala-zlecenie-tytul" data-akcja="historia" title="Historia: kto, kiedy, notatki i zdjęcia">${esc(z.tytul)}</button><span class="slaby">${z.stale ? `<span title="Zadanie powtarzające się">${ikona('powtarzaj', 14)}</span>` : ''}${esc(z.numer)}</span></div>
        <div class="hala-zlecenie-szczegoly">
          <span class="znacznik ${KLASA_STATUSU[z.status] || 'uwaga'}">${esc(z.poCzasie ? 'Po czasie' : z.etykieta)}</span>
          ${z.pilne ? '<span class="znacznik alarm">Pilne</span>' : ''}
          ${/* D56: wymagania (📷 📝 ▣) stoją niżej jako lista odhaczana na żywo — bez drugiego rzędu znaczków. */ ''}
          ${z.maszyny.length && !(z.doZrobienia && z.wymagajSkanu) ? `<span>${z.maszyny.map(m => `${esc((maszyny[m] || {}).nazwa || m)} (${esc(m)})`).join(', ')}</span>` : ''}
          ${z.dlaKogo ? `<span>dla: ${esc(z.dlaKogo)}</span>` : ''}
          ${z.doKierownika ? '<span class="znacznik uwaga">Do rozdzielenia</span>' : ''}
          ${plakietkiCodziennie(z)}
          ${z.niewykonane.length ? `<span class="znacznik alarm">Niewykonane: ${z.niewykonane.length}</span>` : ''}
        </div>
        ${z.opis ? `<p class="hala-zlecenie-opis">${esc(z.opis)}</p>` : ''}
        ${z.spedycja && opcje && opcje.otworzSpedycje ? `<div class="hala-zlecenie-akcje"><button type="button" data-akcja="spedycja">${ikona('ciezarowka', 18)}Otwórz Spedycję</button></div>` : ''}
        ${z.zdjecia.length ? `<div class="hala-zlecenie-zdjecia">${miniatury(z.zdjecia)}</div>` : ''}
        ${z.uwagiZwrotu && z.doZrobienia ? `<p class="hala-zlecenie-zwrot">Kierownik zakładu: ${esc(z.uwagiZwrotu)}</p>` : ''}
        ${z.uwagiPrzekazania && z.doZrobienia ? `<p class="hala-zlecenie-zwrot">Od kierownika: ${esc(z.uwagiPrzekazania)}</p>` : ''}
        ${z.rozdzial ? `<p class="hala-zlecenie-skan" aria-label="Postęp części"><b>${esc(z.rozdzial.tekst)}</b> ${z.rozdzial.osoby.map(o =>
          `<span class="hala-krok-wymogu ${o.znak === '✓' ? 'ok' : ''}">${znakHtml(o.znak)} ${esc(o.kto)}</span>`).join(' ')}</p>` : ''}
        ${z.rozdzial && z.rozdzial.czesci && z.rozdzial.czesci.length ? `<details class="hala-zlecenie-czesci"><summary>Części — szczegóły</summary><ul>${z.rozdzial.czesci.map(c =>
          `<li><b>${znakHtml(c.znak)} ${esc(c.kto)}</b> <span class="slaby">— ${esc(c.stan)}${c.kiedy ? ` ${esc(c.kiedy)}` : ''}</span>${c.powod ? `<p class="hala-zlecenie-zwrot">Nie może: ${esc(c.powod)}</p>` : ''}${c.notatka ? `<p class="hala-zlecenie-opis">${ikona('notatka', 14)}${esc(c.notatka)}</p>` : ''}${c.zdjecia.length ? `<div class="hala-zlecenie-zdjecia">${miniatury(c.zdjecia)}</div>` : ''}</li>`).join('')}</ul></details>` : ''}
        ${z.pozycje.length ? checklista(z, maszyny, s, opcje) : z.doZrobienia ? wymogiNaZywo(z, maszyny, s) : ''}
        ${z.terminOpis || z.zalegle ? `<div class="hala-zlecenie-termin ${z.zalegle ? 'po-terminie-tekst' : ''}">${ikona('zegar', 16)}${esc(z.terminOpis || z.zalegleOpis)}</div>` : ''}
        <div class="hala-zlecenie-kiedy slaby">${esc(z.zlecil || 'Kierownik zakładu')} · ${esc(z.kiedy || '—')}${z.termin && !z.doZrobienia ? ` · termin ${esc(z.termin)}` : ''}</div>
        ${z.doZrobienia && z.przed ? `<div class="hala-zlecenie-termin" role="status">${ikona('klepsydra', 16)}Zrobisz od ${esc(z.odGodz)}${z.termin ? ` do ${esc(z.termin)}` : ''}</div>`
        : z.doZrobienia && z.pozycje.length ? (s.formularz && s.formularz.id === z.id ? formularz(s.formularz) : `<div class="hala-zlecenie-akcje">
          ${z.doKierownika && z.dzialania.przekaz && z.status === 'nowe' && !z.poCzasie ? '<button type="button" class="odbierz" data-akcja="przyjmij">Przyjmuję</button>' : ''}
          ${z.status === 'nowe' && !z.poCzasie && !(z.doKierownika && z.dzialania.przekaz) && opcje && opcje.przyjmijChecklisty && opcje.przyjmijChecklisty(z) ? '<button type="button" class="odbierz" data-akcja="przyjmij">Przyjmuję</button>' : ''}
          ${z.dzialania.przekaz ? '<button type="button" data-akcja="przekaz">Przekaż</button>' : ''}
          ${z.postepPozycji && z.postepPozycji.pelne ? '<button type="button" class="zielony" data-akcja="wykonane">Zrobione</button>' : ''}
          ${z.zamkniecieZmiany ? '<button type="button" class="glowny" data-akcja="zamknij-zmiane">Zamknij z tym, co jest</button>' : ''}
          <button type="button" data-akcja="nie-moge">Nie mogę</button></div>
          ${z.doKierownika && z.dzialania.przekaz && z.status === 'nowe' ? '<p class="slaby hala-zlecenie-podpowiedz">Zrobisz je sam („Przyjmuję”) albo przekażesz jednej osobie — zadania cyklicznego nie da się rozdzielić na kilka osób.</p>' : ''}`)
        : z.doZrobienia ? (s.formularz && s.formularz.id === z.id ? formularz(s.formularz) : akcjeKarty(z, s)) : z.rozdzielone ? `<div class="hala-zlecenie-akcje">${z.dzialania.rozdziel ? '<button type="button" data-akcja="rozdziel">Rozdziel</button>' : ''}</div>`
        : `${z.zdjeciaWykonania.length ? `<div class="hala-zlecenie-zdjecia">${miniatury(z.zdjeciaWykonania)}</div>` : ''}<div class="hala-zlecenie-kiedy slaby">Wysłane do kierownika</div>`}
      </article>`;
    // Zaległe osobno i z numerami 1, 2, 3… — kolejność roboty, a nie tylko kolor (jak „Zaległe dostawy” w GK Trasy).
    const { zal, doZ, roz, wys } = sekcjeListy(lista);
    // K-H4: liczby na obu filtrach — bieżący z listy, drugi policzony tak samo (ten sam kontekst, tylko inne „moje”).
    const listaFiltra = moje => wiersze(hala.obiekty('zlecenie'), kontekst(hala, Object.assign({}, opcje, { moje: moje ? ja : null,
                                                                                               zostaw: s.formularz ? s.formularz.id : null })));
    const ileNaFiltrze = opcje.tylko ? null : { wszystkie: ileKart(s.moje ? listaFiltra(false) : lista), moje: ileKart(s.moje ? lista : listaFiltra(true)) };
    const liczbaFiltra = kod => ` <span class="hala-filtr-ile">${ileNaFiltrze[kod]}</span>`;
    // Pusty ekran mówi, co dalej (audyt 2026-11-09): nowe zlecenia pojawiają się same, a „Moje” da się przełączyć na całość.
    const pusto = s.moje ? 'Nie masz przypisanych zadań. Dotknij „Wszystkie”, żeby zobaczyć zadania działu.'
      : 'Brak zadań do zrobienia. Nowe pojawią się tu same.';
    // Kursor w polu tekstowym — przerysowanie nie może go zabrać (tekst i tak jest w stanie).
    const wPolu = document.activeElement && el.contains(document.activeElement) && document.activeElement.matches('[data-pole], [data-postep-pole], [data-pozycja-pole], [data-pozycja-wz]');
    const poleZFocusem = wPolu ? ['[data-pole]', '[data-postep-pole]', '[data-pozycja-pole]', '[data-pozycja-wz]'].find(x => document.activeElement.matches(x)) : null;
    const role = (hala.pracownik && hala.pracownik.role) || [];
    const DZ = global.HalaDzialania;
    // D55: skan QR maszyny (menu: wykonaj zadanie / zgłoś awarię / nieprawidłowość), zgłoszenie do kierownika, narzędzia (mistrz).
    const narzedziaGory = DZ && !opcje.bezDzialan && !naPulpicie ? `<div class="hala-zlecenia-dzialania">
        <button type="button" data-gora="zglos">${ikona('notatka', 16)}Zgłoś nieprawidłowość</button>
        ${mozeOdlozycNarzedzia(hala) ? `<button type="button" data-gora="narzedzia">${ikona('narzedzia', 16)}Odłóż narzędzia</button>` : ''}
      </div>${s.info ? `<p class="hala-zlecenia-info" role="status">${esc(s.info)}</p>` : ''}` : '';
    const moje = mojeZgloszenia(hala, ja, opcje.opcjeZgloszen);
    // D60: opcje.tylko — jedno zlecenie (okno „▶ Wykonaj” w Panelu): bez nagłówka, filtra i zgłoszeń osoby.
    el.innerHTML = `<div class="hala-zlecenia">
      ${narzedziaGory}
      ${naPulpicie ? `<div class="hala-zlecenia-naglowek"><h2>Zadania na tę zmianę <span class="hala-filtr-ile">${ileKart(lista)}</span></h2></div>`
        : opcje.tylko ? '' : `<div class="hala-zlecenia-naglowek"><h2>${esc(naglowekListy(opcje, lista))}</h2>
        <div class="hala-zlecenia-filtr" role="group" aria-label="Które zadania">
          <button type="button" data-filtr="wszystkie" aria-pressed="${!s.moje}">Wszystkie${liczbaFiltra('wszystkie')}</button>
          <button type="button" data-filtr="moje" aria-pressed="${s.moje}">Moje${liczbaFiltra('moje')}</button></div></div>`}
      ${zal.length ? `<h3 class="hala-zlecenia-zalegle">Zaległe — zrób najpierw <span class="hala-zlecenia-ile">${zal.length}</span></h3>
        ${zal.map((z, i) => wiersz(z, numerZaleglego(i, zal.length))).join('')}${doZ.length ? '<h3>Pozostałe do zrobienia</h3>' : ''}` : ''}
      ${doZ.map(z => wiersz(z)).join('') || (zal.length ? '' : `<p class="hala-zlecenia-pusto">${pusto}</p>`)}
      ${roz.length ? `<h3>Rozdzielone</h3>${roz.map(z => wiersz(z)).join('')}` : ''}
      ${wys.length ? `<h3>Czeka na kierownika</h3>${wys.map(z => wiersz(z)).join('')}` : ''}
      ${moje.length && !opcje.tylko && !naPulpicie ? `<h3>Moje zgłoszenia i narzędzia</h3>${moje.map(g => `<div class="hala-zgloszenie ${esc(g.klasa)}" data-typ="${esc(g.typ)}" data-id="${esc(g.id)}">
          <button type="button" class="hala-zlecenie-tytul" data-historia>${esc(g.tytul)}</button>
          <span class="znacznik ${esc(g.klasa)}">${esc(g.status)}</span>${g.odpowiedz ? `<p class="hala-zlecenie-opis">${esc(g.odpowiedz)}</p>` : ''}</div>`).join('')}` : ''}
    </div>`;
    podepnijPolaPlikow(el, hala);
    pilnujInfo(el, s);
    for (const img of el.querySelectorAll('img[data-plik]')) hala.adresPliku(img.dataset.plik).then(u => { img.src = u; }).catch(() => {});
    podepnijPliki(el, hala);
    if (wPolu) { const p = el.querySelector(poleZFocusem); if (p) { p.focus(); p.setSelectionRange(p.value.length, p.value.length); } }
    if (!el.dataset.halaZlecenia) {
      el.dataset.halaZlecenia = '1';
      el.addEventListener('click', ev => { if (zNaszejTresci(ev, el)) akcja(ev, el, hala, stan(el).opcje); });
      el.addEventListener('input', ev => {
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-pole]') && s.formularz) { s.formularz.tekst = ev.target.value; odswiezBlokade(el, s.formularz); zapiszSzkic(hala, s.formularz); }
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-postep-pole]') && s.notatka) s.notatka.tekst = ev.target.value;
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-pozycja-pole]') && s.poz) { s.poz.tekst = ev.target.value; s.poz.blad = null; odswiezPozycje(el, s.poz); zapiszSzkic(hala, s.poz); }
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-wz-numer]') && s.formularz) { s.formularz.numerWz = ev.target.value; zapiszSzkic(hala, s.formularz); }
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-pozycja-wz]') && s.poz) { s.poz.numerWz = ev.target.value; s.poz.blad = null; odswiezPozycje(el, s.poz); zapiszSzkic(hala, s.poz); }
      });
      el.addEventListener('change', async ev => {
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-powod-rodzaj]') && s.formularz) {
          s.formularz.powodRodzaj = ev.target.value; s.formularz.blad = null; odswiezBlokade(el, s.formularz); zapiszSzkic(hala, s.formularz);
          return;
        }
        if (zNaszejTresci(ev, el) && ev.target.matches('[data-pilne]')) {
          const f = ev.target.closest('.hala-pozycja-panel') ? s.poz : s.formularz;
          if (f) { f.pilne = !!ev.target.checked; zapiszSzkic(hala, f); }
          return;
        }
        if (ev.halaWybor || !zNaszejTresci(ev, el)) return;
        return wyborPlikow(ev, el, hala);
      });
    }
  }

  async function akcja(ev, el, hala, opcje) {
    const s = stan(el);
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.filtr) { s.moje = b.dataset.filtr === 'moje'; return rysuj(el, hala, s.opcje || opcje); }
    const DZ = global.HalaDzialania;
    const o = s.opcje || opcje;
    const info = (t, zostaje) => { if (zostaje) uwaga(s, t); else s.info = t; rysuj(el, hala, o); if (o.komunikat) o.komunikat(t); };
    if (b.dataset.gora && DZ) {
      if (b.dataset.gora === 'zglos') DZ.zglos(hala, { gotowe: info });
      if (b.dataset.gora === 'narzedzia') DZ.odlozNarzedzia(hala, { gotowe: info });
      return;
    }
    if (b.dataset && 'historia' in b.dataset && DZ) {
      const g = b.closest('[data-typ]');
      return DZ.historia(hala, g.dataset.typ, g.dataset.id);
    }
    const art = b.closest('[data-id]');
    if (!art || !b.dataset.akcja) return;
    const id = art.dataset.id;
    // „Więcej” przełącza dodatkowe czynności karty; każda inna czynność zamyka to menu.
    if (b.dataset.akcja === 'wiecej') { s.wiecej = s.wiecej === id ? null : id; return rysuj(el, hala, o); }
    if (b.dataset.akcja === 'checklista-przelacz') { if (s.rozw.has(id)) s.rozw.delete(id); else s.rozw.add(id); return rysuj(el, hala, o); }
    if (b.dataset.akcja === 'spedycja') {
      const sp = zaladunekZadania(((hala.obiekt('zlecenie', id) || {}).dane) || {});
      if (sp && o.otworzSpedycje) o.otworzSpedycje(sp);
      return;
    }
    s.wiecej = null;
    try {
      if (b.dataset.akcja === 'historia' && DZ) return DZ.historia(hala, 'zlecenie', id);
      // Aplikacja może wymagać przyjęcia checklisty przed odhaczaniem (GK Produkcja: „Przyjmuję zadania”) — opcja zwraca tekst albo null.
      if (b.dataset.akcja === 'pozycja' && o.najpierwPrzyjmij) { const t = o.najpierwPrzyjmij(hala.obiekt('zlecenie', id)); if (t) return info(t, true); }
      if (b.dataset.akcja.startsWith('pozycja')) return akcjaPozycji(b, el, hala, o, id);
      // D76: okna „Przekaż” i „Rozdziel” są wspólne z Panelem (dzialania.js).
      if (b.dataset.akcja === 'przekaz' && DZ) return DZ.przekaz(hala, id, { gotowe: info });
      if (b.dataset.akcja === 'rozdziel' && DZ) return DZ.rozdziel(hala, id, { gotowe: info });
      if (b.dataset.akcja === 'zamknij-zmiane') return zapytajOZamknieciu(hala, id, { komunikat: t => info(t) });
      if (b.dataset.akcja === 'przyjmij') {
        const zp = hala.obiekt('zlecenie', id);
        if (zp && ((zp.dane || {}).pozycje || []).length && !(await potwierdzKonto(hala, zp))) return;   // checklista: najpierw „dobre konto?”
        await zCofnieciem(hala, 'zlecenie.przyjete', id, {}, o); ostrzezPoprzednia(hala, [id]);
      }
      if (b.dataset.akcja === 'wykonane') {
        // D56: wszystko już zrobione krok po kroku — „Zrobione” wysyła od razu, bez formularza robionego „na raz”.
        const z = wiersze([hala.obiekt('zlecenie', id)].filter(Boolean), kontekst(hala, Object.assign({}, o, { moje: null, zostaw: id })))[0];
        if (z && (z.wymagajZdjecia || z.wymagajNotatki || z.wymagajSkanu) && !brakuje(wymaganiaZ(z, hala), { rodzaj: 'wykonane' }).length) {
          await zCofnieciem(hala, 'zlecenie.wykonane', id, {}, o);
          reakcja(hala, id);
          s.info = 'Wysłane do kierownika — wymagania były już spełnione';
          return rysuj(el, hala, o);
        }
      }
      if (b.dataset.akcja === 'wykonane' || b.dataset.akcja === 'nie-moge') {
        return otworzFormularz(el, hala, o, id, b.dataset.akcja === 'wykonane' ? 'wykonane' : 'odrzucone', null);
      }
      if (b.dataset.akcja === 'postep-dzis' || b.dataset.akcja === 'postep-notatka') { s.notatka = { id, tekst: '', dzis: b.dataset.akcja === 'postep-dzis' }; rysuj(el, hala, o); const p = el.querySelector('[data-postep-pole]'); if (p) p.focus(); return; }
      if (b.dataset.akcja === 'postep-notatka-anuluj') { s.notatka = null; return rysuj(el, hala, o); }
      if (b.dataset.akcja === 'postep-notatka-zapisz' && s.notatka) {
        const t = s.notatka.tekst.trim();
        if (!t) { uwaga(s, 'Napisz notatkę albo dotknij „Anuluj”.'); return rysuj(el, hala, o); }
        await dopiszPostep(hala, id, { uwagi: t });
        s.info = s.notatka.dzis ? 'Postęp zapisany — kierownik już go widzi' : 'Notatka zapisana — kierownik już ją widzi'; s.notatka = null;
        return rysuj(el, hala, o);
      }
      if (b.dataset.akcja === 'postep-skan') {
        const z = wiersze([hala.obiekt('zlecenie', id)].filter(Boolean), kontekst(hala, Object.assign({}, o, { moje: null, zostaw: id })))[0] || {};
        if (!global.HalaSkaner || !global.Hala) { uwaga(s, 'Brak skanera. Odśwież aplikację.'); return rysuj(el, hala, o); }
        const nazwy = (z.maszyny || []).map(m => ((((hala.slowniki || {}).maszyny || {})[m] || {}).nazwa || m));
        const tekst = await global.HalaSkaner.skanuj({ tytul: `Zeskanuj QR: ${nazwy.join(', ')}`, podpowiedz: 'Naklejka z kodem na maszynie' });
        if (tekst === null || tekst === undefined) return;
        const w = skanMaszyny(tekst, z.maszyny, hala.slowniki, global.Hala.odczytajKod);
        if (w.kod) await dopiszPostep(hala, id, { skan: w.kod });
        if (w.kod) s.info = `Zeskanowano ${((((hala.slowniki || {}).maszyny || {})[w.kod] || {}).nazwa || w.kod)} — zapisane w zadaniu`;
        else uwaga(s, w.blad);
        return rysuj(el, hala, o);
      }
      if (b.dataset.akcja === 'skanuj' && s.formularz) {
        const f = s.formularz;
        if (!global.HalaSkaner || !global.Hala) { f.blad = 'Brak skanera. Odśwież aplikację.'; return rysuj(el, hala, s.opcje || opcje); }
        const tekst = await global.HalaSkaner.skanuj({ tytul: `Zeskanuj QR maszyny: ${f.wymagania.maszynaNazwa || ''}`,
                                                       podpowiedz: 'Naklejka z kodem na maszynie' });
        if (s.formularz !== f || tekst === null || tekst === undefined) return;     // anulowano albo formularz już zamknięty
        const w = skanMaszyny(tekst, f.wymagania.maszyny && f.wymagania.maszyny.length ? f.wymagania.maszyny : f.wymagania.maszyna,
                              hala.slowniki, global.Hala.odczytajKod);
        if (w.kod) { f.skany = [...new Set([].concat(f.skany || [], [w.kod]))]; f.skan = w.kod; zapiszSzkic(hala, f, true); }
        f.blad = w.blad || null;
        return rysuj(el, hala, s.opcje || opcje);
      }
      if (b.dataset.akcja === 'usun-zdjecie' && s.formularz) {
        // W trakcie dodawania łańcuch uzupełnia tę samą tablicę — usuwanie po indeksie trafiłoby w inne zdjęcie.
        if (s.formularz.dodaje) { s.formularz.blad = 'Poczekaj chwilę — zdjęcia jeszcze się dodają.'; return rysuj(el, hala, s.opcje || opcje); }
        const [p] = s.formularz.pliki.splice(+b.dataset.nr, 1);
        if (p && p.id && hala.usunPlik) hala.usunPlik(p.id).catch(() => {});
        zapiszSzkic(hala, s.formularz, true);
        return rysuj(el, hala, s.opcje || opcje);
      }
      if (b.dataset.akcja === 'usun-wz' && s.formularz) {                // 1.53.0: WZ w „Zrobione”
        if (s.formularz.dodaje) { s.formularz.blad = 'Poczekaj chwilę — pliki jeszcze się dodają.'; return rysuj(el, hala, s.opcje || opcje); }
        const [p] = (s.formularz.plikiWz || []).splice(+b.dataset.nr, 1);
        if (p && p.id && hala.usunPlik) hala.usunPlik(p.id).catch(() => {});
        zapiszSzkic(hala, s.formularz, true);
        return rysuj(el, hala, s.opcje || opcje);
      }
      if (b.dataset.akcja === 'anuluj-formularz') { zwolnij(s.formularz); s.formularz = null; return rysuj(el, hala, s.opcje || opcje); }
      if (b.dataset.akcja === 'wyslij' && s.formularz) {
        const f = s.formularz, tekst = f.tekst.trim();
        if (f.dodaje) { f.blad = 'Poczekaj chwilę — zdjęcia jeszcze się dodają.'; return rysuj(el, hala, s.opcje || opcje); }
        const brak = brakuje(f.wymagania, f);
        if (brak.length) { f.blad = komunikatBraku(f, brak); return rysuj(el, hala, s.opcje || opcje); }
        // Stan „wysyła” w formularzu, a nie tylko na przycisku: zmniejszanie kilku zdjęć trwa sekundy, a każde zdarzenie
        // z hali w tym czasie przerysowuje ekran (rysuj) — przycisk wracał aktywny i drugie dotknięcie wysyłało zdjęcia
        // i „zlecenie.wykonane” drugi raz (przegląd 2026-10-06).
        if (f.wysyla) return;
        f.wysyla = true;
        b.disabled = true;
        if (f.rodzaj === 'odrzucone') {
          await hala.zapisz('zlecenie.odrzucone', id, { powod: tekst, rodzaj_powodu: f.powodRodzaj });   // 1.51.0: rodzaj — nowe pole
        } else {
          const dane = tekst ? { uwagi: tekst } : {};
          if (f.pilne && !f.checklista) dane.pilne = true;
          const zdjecia = [];
          for (const p of f.pliki) zdjecia.push(p.id);               // zdjęcia już są w kolejce telefonu (dodajZdjeciaDoFormularza)
          if (zdjecia.length) dane.zdjecia = zdjecia;
          if (f.wymagania.wymagajWz) {                                // 1.53.0: WZ (transport wewnętrzny) — też już w kolejce telefonu
            const wzZdj = (f.plikiWz || []).filter(p => !p.plik).map(p => p.id);
            if (wzZdj.length) dane.wz_zdjecia = wzZdj;
            const zal = zalacznikiFormularza({ pliki: f.plikiWz || [] });
            if (zal.length) dane.zalaczniki = zal;
            if (numerWz(f.numerWz)) dane.numer_wz = numerWz(f.numerWz);
          }
          // Kilka maszyn zeskanowanych w formularzu: wszystkie oprócz ostatniej idą krokiem postępu, ostatnia — z „Zrobione”.
          const skany = (f.skany || []).filter(m => !((f.wymagania.juz || {}).skany || []).includes(m));
          for (const m of skany.slice(0, -1)) await dopiszPostep(hala, id, { skan: m });
          if (skany.length) dane.skan = skany[skany.length - 1];
          await zCofnieciem(hala, 'zlecenie.wykonane', id, dane, o);
          reakcja(hala, id);
        }
        zwolnij(f);
        s.formularz = null;
        rysuj(el, hala, s.opcje || opcje);
      }
    } catch (e) {
      if (s.formularz) { s.formularz.wysyla = false; s.formularz.blad = (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'; rysuj(el, hala, s.opcje || opcje); }
      else {
        // Bez formularza (np. szybkie „Zrobione”): komunikat GK (toast aplikacji) i napis w karcie, nie alert() przeglądarki.
        const tekstBledu = (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.';
        uwaga(s, tekstBledu);
        rysuj(el, hala, o);
        if (o.komunikat) o.komunikat(tekstBledu, 'blad');
      }
    }
  }

  /* Formularz „Zrobione” / „Nie mogę” w karcie zlecenia. skan — kod maszyny już zeskanowany (menu po skanie QR,
     D55): wymóg skanu jest wtedy spełniony od razu, o ile to maszyna zlecenia. */
  function otworzFormularz(el, hala, opcje, id, rodzaj, skan) {
    const s = stan(el);
    const z = wiersze([hala.obiekt('zlecenie', id)].filter(Boolean), kontekst(hala, Object.assign({}, opcje, { moje: null, zostaw: id })))[0] || {};
    zwolnij(s.formularz);
    const zgodny = skan && (z.maszyny || []).includes(skan) ? skan : null;
    s.formularz = { id, rodzaj, tekst: '', pliki: [], plikiWz: [], numerWz: '', blad: null, skan: zgodny, skany: zgodny ? [zgodny] : [], wymagania: wymaganiaZ(z, hala),
                    checklista: !!(z.pozycje && z.pozycje.length), powodRodzaj: '', powody: powodyNieMoge(hala), dzial: z.dzial || null };
    rysuj(el, hala, opcje);
    const art = el.querySelector(`[data-id="${CSS && CSS.escape ? CSS.escape(id) : id}"]`);
    if (art && art.scrollIntoView) art.scrollIntoView({ block: 'center' });
    // Z wymaganym zdjęciem albo skanem zaczyna się od aparatu, a nie od klawiatury zasłaniającej pół ekranu.
    // „Nie mogę” (1.51.0) zaczyna się od wyboru z listy, co przeszkodziło.
    if (rodzaj === 'odrzucone') { const p = el.querySelector('[data-powod-rodzaj]'); if (p) p.focus(); }
    else if (!s.formularz.wymagania.wymagajZdjecia && !(s.formularz.wymagania.wymagajSkanu && !s.formularz.skan)) { const p = el.querySelector('[data-pole]'); if (p) p.focus(); }
  }

  /* Wymagania zlecenia dla formularza i „Zrobione” (D56: z postępem i listą maszyn). */
  function wymaganiaZ(z, hala) {
    const sl = (hala && hala.slowniki && hala.slowniki.maszyny) || {};
    const nazwy = {};
    for (const m of z.maszyny || []) nazwy[m] = (sl[m] || {}).nazwa || m;
    return { wymagajZdjecia: !!z.wymagajZdjecia, wymagajNotatki: !!z.wymagajNotatki, wymagajSkanu: !!z.wymagajSkanu,
             wymagajWz: !!z.wymagajWz, zaladunek: !!z.spedycja,       // 1.53.0: plik WZ osobno od zdjęcia ładunku
             maszyna: z.maszyna, maszyny: z.maszyny || [], nazwy, juz: z.juz || {},
             maszynaNazwa: (z.maszyny || []).map(m => nazwy[m]).join(', ') };
  }

  const godzinaLok = t => { const ms = Date.parse(t); const H = global.Hala; if (isNaN(ms) || !H || !H.lokalny) return '';
    const l = H.lokalny(ms); return `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`; };

  /* D56: wymagania i postęp na karcie — co odhaczone (✓), co jeszcze (○), kto i kiedy dopisał krok; czynność, która
     zalicza zlecenie sama (próba KJ/lidera, przegląd UR). */
  /* 21.12 (dzień testów): plakietki wymagań zaznaczają się w trakcie wypełniania „Zrobione” — zdjęcie dodane w formularzu, notatka wpisana
     (jeszcze przed wysłaniem), WZ dołączone; wcześniej tylko po zapisanym postępie (z.juz). Czysta funkcja. */
  function wymogiZaliczone(juz, f) {
    const j = juz || {}, w = f && f.rodzaj === 'wykonane' ? f : null;
    return { zdjecie: (j.zdjecia || 0) > 0 || !!(w && (w.pliki || []).length), notatka: !!j.notatka || !!(w && String(w.tekst || '').trim()),
             wz: !!(w && (w.plikiWz || []).length) };
  }

  function wymogiNaZywo(z, maszyny, s) {
    const nazwa = m => (maszyny[m] || {}).nazwa || m;
    const skany = new Set(z.juz.skany || []);
    const krok = (ok, tekst, wymog) => (wymog
      ? `<span class="hala-krok-wymogu ${ok ? 'ok' : ''}" data-wymog="${wymog}"><span data-znak>${ok ? znakHtml('✓') : '○'}</span> ${tekst}</span>`
      : `<span class="hala-krok-wymogu ${ok ? 'ok' : ''}">${ok ? znakHtml('✓') : '○'} ${tekst}</span>`);
    const zal = wymogiZaliczone(z.juz, s && s.formularz && s.formularz.id === z.id ? s.formularz : null);
    const wymogi = [];
    if (z.wymagajSkanu) for (const m of z.maszyny) wymogi.push(krok(skany.has(m), `${ikona('skan', 14)}${esc(nazwa(m))}`));
    if (z.wymagajZdjecia) wymogi.push(krok(zal.zdjecie, `${z.spedycja ? 'zdjęcie ładunku' : 'zdjęcie'}${z.juz.zdjecia > 1 ? ` (${z.juz.zdjecia})` : ''}`, 'zdjecie'));
    if (z.wymagajWz) wymogi.push(krok(zal.wz, `${ikona('dokument', 14)}plik WZ`, 'wz'));          // 1.53.0: dołącza się przy „Zrobione”
    if (z.wymagajNotatki) wymogi.push(krok(zal.notatka, 'notatka', 'notatka'));
    const CZYNNOSCI = { proba: ikona('proba', 16) + 'Zaliczy się samo, gdy zapiszesz próbę jakościową', przeglad: ikona('przeglady', 16) + 'Zaliczy się samo po przeglądzie UR' };
    const ostatnie = z.postep.slice(-3).map(e => `${esc(godzinaLok(e.czas))} ${e.skan ? `${ikona('skan', 14)}${esc(nazwa(e.skan))}` : ''}${[].concat(e.zdjecia || []).length ? ' ' + ikona('aparat', 14) : ''}${e.uwagi ? ` ${ikona('notatka', 14)}${esc(String(e.uwagi).slice(0, 60))}` : ''}`);
    return `${wymogi.length ? `<div class="hala-zlecenie-wymogi" aria-label="Wymagania">${wymogi.join('')}</div>` : ''}
      ${z.czynnosc ? `<p class="hala-zlecenie-czynnosc">${CZYNNOSCI[z.czynnosc] || ''}${z.maszyny.length ? ` na: ${esc(z.maszyny.map(nazwa).join(', '))}` : ''}</p>` : ''}
      ${ostatnie.length ? `<p class="hala-zlecenie-postep slaby">Zrobione dotąd: ${ostatnie.join(' · ')}${z.postep.length > 3 ? ` (+${z.postep.length - 3})` : ''}</p>` : ''}`;
  }

  /* ---------------------------------------------------------------- D67: checklista w karcie zlecenia

     Pozycje jedna pod drugą: ✓ zrobione, – pominięte, ○ do zrobienia (czerwone po godzinie). Dotknięcie otwiera pozycję
     w karcie: wymagania tej pozycji (📷 zdjęcie, 📝 notatka, ▣ skan QR maszyny), „✓ Odhacz”, „Pomiń” (z powodem
     w notatce), przy zrobionej — „Cofnij”. Czynność (obsada, próba, audyt BHP, przekazanie) — aplikacja, która ma jej
     formularz, podaje opcje.czynnosc = { nazwy: {kod: napis}, wykonaj(zlecenie, pozycja) } (GK Produkcja); próba i przegląd
     odhaczają się też same (hub). Ostatnia pozycja wysyła „Zrobione” sama (odhaczPozycje → zakonczJesliGotowe). */
  const ZNAK_POZYCJI = { wykonana: '✓', pominieta: '–', niewykonana: '✗', 'po-terminie': '○', czeka: '○', przed: '⏳' };
  // Ikona czynności pozycji (liniowa, gk-ikony.js); obchód to ▣ — znak skanu QR jak na naklejkach.
  const IKONA_CZYNNOSCI = { obsada: 'konta', proba: 'proba', bhp: 'ratunek', przekazanie: 'zlecenia', przeglad: 'przeglady' };

  function checklista(z, maszyny, s, opcje) {
    const nazwaM = m => (maszyny[m] || {}).nazwa || m;
    const p = z.postepPozycji || { gotowe: 0, wszystkie: z.pozycje.length };
    const otwarta = s.poz && s.poz.id === z.id ? s.poz : null;
    // Właściciel 2026-11-10: długa checklista (np. „Plan zmiany lidera”) zwinięta do jednej linii „Checklista: 3 z 8” — dotknięcie
    // rozwija, nic nie znika. Rozwinięta, gdy ktoś ją rozwinął albo ma otwartą pozycję; krótka (do 3 pozycji) zawsze widoczna.
    // W oknie jednego zlecenia („▶ Wykonaj”, opcje.tylko) checklista jest jedyną treścią — tam zawsze rozwinięta.
    const dluga = z.pozycje.length > 3 && !(opcje && opcje.tylko);
    const rozwinieta = !dluga || s.rozw.has(z.id) || !!otwarta;
    // 1.48.0: zadanie WZ od magazynu (bez odbioru, jednorazowe) ma dwie pozycje, ale nie jest zadaniem cyklicznym — nagłówek „Do zrobienia”.
    return `<div class="hala-checklista" aria-label="${z.bezOdbioru ? 'Do zrobienia' : 'Zadanie cykliczne'}">
      ${dluga ? `<button type="button" class="hala-checklista-naglowek hala-checklista-przelacz" data-akcja="checklista-przelacz" aria-expanded="${rozwinieta}">${ikona('lista', 16)}Zadanie cykliczne: <b>${p.gotowe} z ${p.wszystkie}</b>${ikona(rozwinieta ? 'szewron-gora' : 'szewron-dol', 16, 'po')}</button>`
        : `<div class="hala-checklista-naglowek">${ikona('lista', 16)}${z.bezOdbioru ? 'Do zrobienia' : 'Zadanie cykliczne'}: <b>${p.gotowe} z ${p.wszystkie}</b></div>`}
      ${!rozwinieta ? '' : z.pozycje.map(q => `<button type="button" class="hala-pozycja stan-${esc(q.stan)}" data-akcja="pozycja" data-pozycja="${esc(q.id)}" aria-expanded="${!!(otwarta && otwarta.pozycja === q.id)}" ${z.doZrobienia && !z.przed && q.stan !== 'przed' ? '' : 'disabled'}>
          <span class="hala-pozycja-znak" aria-hidden="true">${znakHtml(ZNAK_POZYCJI[q.stan], 16)}</span>
          ${q.odGodz || q.godz ? `<span class="hala-pozycja-godz">${esc(q.odGodz ? (q.godz ? `${q.odGodz}–${q.godz}` : `od ${q.odGodz}`) : q.godz)}</span>` : ''}
          <span class="hala-pozycja-nazwa">${esc(q.nazwa)}${q.zwrot ? `<span class="hala-pozycja-zwrot">${ikona('powtarzaj', 14)} Wróciła od kierownika${q.zwrot.uwagi ? `: ${esc(q.zwrot.uwagi)}` : ''}</span>` : ''}${q.maszyny.length === 1 ? ` <span class="slaby">· ${esc(nazwaM(q.maszyny[0]))}</span>`
            : q.maszyny.length > 1 ? ` <span class="slaby">· ${q.maszyny.length} maszyn${q.wymagajSkanu ? ` · ${ikona('skan', 12)}${q.maszyny.filter(m => q.skany.includes(m)).length}/${q.maszyny.length}` : ''}</span>` : ''}</span>
          <span class="hala-pozycja-wymogi" aria-hidden="true">${q.czynnosc ? (IKONA_CZYNNOSCI[q.czynnosc] ? ikona(IKONA_CZYNNOSCI[q.czynnosc], 16) : ikona('skan', 16)) : ''}${q.wymagajZdjecia || q.wymagajWz ? ikona('aparat', 16) : ''}${q.wymagajNotatki ? ikona('notatka', 16) : ''}${q.wymagajRcp ? ikona('osoba', 16) : ''}${q.wymagajSkanu && q.czynnosc !== 'obchod' ? ikona('skan', 16) : ''}</span>
        </button>${otwarta && otwarta.pozycja === q.id ? formularzPozycji(z, q, otwarta, opcje, nazwaM) : ''}`).join('')}
    </div>`;
  }

  function wymaganiaPozycji(q, z, slowniki) {
    // Obchód bez wskazanej maszyny: dowolna maszyna z linii zlecenia (bez linii — dowolna w zakładzie).
    const wszystkie = Object.entries((slowniki && slowniki.maszyny) || {}).filter(([, m]) => !z.linia || !m || !m.linia || m.linia === z.linia).map(([k]) => k);
    return { wymagajZdjecia: q.wymagajZdjecia, wymagajNotatki: q.wymagajNotatki, wymagajSkanu: q.wymagajSkanu, wymagajWz: !!q.wymagajWz,
             bezPominiecia: !!(z.bezOdbioru || q.wymagajWz),       // 1.48.0: serwer i tak odmówi (Hala.bladWzPozycji) — przycisku nie pokazujemy
             maszyny: q.maszyny && q.maszyny.length ? q.maszyny.slice() : [], doSkanu: q.maszyny && q.maszyny.length ? q.maszyny.slice() : wszystkie,
             juz: { skany: (q.skany || []).slice() } };
  }

  function formularzPozycji(z, q, f, opcje, nazwaM) {
    const kto = q.wpis && q.wpis.autor ? (((global.Hala && f.pracownicy) || []).find(x => x.id === q.wpis.autor) || {}).nazwa || q.wpis.autor : '';
    if (q.stan === 'wykonana') {
      return `<div class="hala-pozycja-panel"><p class="ok-tekst">Zrobione ${esc(godzinaLok(q.wpis.czas))}${kto ? ` · ${esc(kto)}` : ''}</p>
        ${q.wpis.numer_wz ? `<p>Numer WZ: <b>${esc(q.wpis.numer_wz)}</b></p>` : ''}
        ${q.wpis.uwagi ? `<p>${esc(q.wpis.uwagi)}</p>` : ''}${q.wpis.skan ? `<p class="slaby">${ikona('skan', 14)}${esc(nazwaM(q.wpis.skan))}</p>` : ''}
        ${[].concat(q.wpis.zdjecia || []).length || plikiWpisu(q.wpis).length ? `<div class="hala-zlecenie-zdjecia">${miniatury([].concat(q.wpis.zdjecia || []))}${plikiWpisu(q.wpis).map(kafelekPliku).join('')}</div>` : ''}
        <div class="hala-zlecenie-akcje"><button type="button" data-akcja="pozycja-zamknij">Zamknij</button>
          <button type="button" data-akcja="pozycja-cofnij">Cofnij odhaczenie</button></div></div>`;
    }
    // D96: pozycję z wymogiem „RCP” odhacza serwer, gdy Lider/Mistrz sprawdzi ludzi swojej zmiany i wpisze notatkę — tu tylko droga do ekranu RCP.
    if (q.wymagajRcp) {
      return `<div class="hala-pozycja-panel">
        ${q.opis ? `<p class="hala-pozycja-opis">${esc(q.opis)}</p>` : ''}
        <p>${ikona('osoba', 16)}Odhaczy się sama, gdy sprawdzisz w RCP ludzi swojej zmiany i napiszesz notatkę.</p>
        <div class="hala-zlecenie-akcje"><button type="button" data-akcja="pozycja-zamknij">Zamknij</button>
          <button type="button" class="glowny" data-akcja="pozycja-rcp">${ikona('osoba', 16)}Sprawdź ludzi w RCP</button></div></div>`;
    }
    const w = f.wymagania;
    const opisPozycji = q.opis ? `<p class="hala-pozycja-opis">${esc(q.opis)}</p>` : '';
    const wielo = q.czynnosc !== 'obchod' && q.maszyny.length > 0;          // 2026-10-26: skany liczą się od razu (postęp pozycji)
    const zesk = new Set([].concat(q.skany || [], (w.juz || {}).skany || []));
    const brak = brakuje(w, { rodzaj: 'wykonane', tekst: f.tekst, pliki: f.pliki, skan: f.skan, skany: [...zesk], numerWz: f.numerWz });
    // 1.52.0 (właściciel 18.12): pozycja „Dokument WZ” — zdjęcie albo plik (PDF, skan…) obowiązkowo; numer WZ nieobowiązkowy, nie zdejmuje „wymagane”.
    const brakWz = w.wymagajWz && !f.pliki.length;
    const pole = (wymagane, nazwa) => `${nazwa} <span class="slaby">(${wymagane ? 'wymagane' : 'można pominąć'})</span>`;
    const cz = q.czynnosc && opcje && opcje.czynnosc && (opcje.czynnosc.nazwy || {})[q.czynnosc];
    const samo = !cz && (q.czynnosc === 'proba' || q.czynnosc === 'przeglad')
      ? `<p class="hala-zlecenie-czynnosc">${q.czynnosc === 'proba' ? ikona('proba', 16) + 'Odhaczy się samo, gdy zapiszesz próbę' : ikona('przeglady', 16) + 'Odhaczy się samo po przeglądzie UR'}${q.maszyna ? ` na: ${esc(nazwaM(q.maszyna))}` : ''}</p>` : '';
    return `<div class="hala-pozycja-panel">
      ${opisPozycji}
      ${q.zwrot ? `<p class="hala-pozycja-zwrot-opis">Kierownik zakładu zwrócił tę pozycję do poprawy${q.zwrot.uwagi ? `: ${esc(q.zwrot.uwagi)}` : ''}</p>` : ''}
      ${q.stan === 'pominieta' ? `<p class="slaby">Pominięte: ${esc((q.wpis || {}).powod || '')} — możesz jednak odhaczyć.</p>` : ''}
      ${cz ? `<button type="button" class="glowny szeroki" data-akcja="pozycja-czynnosc">${ikona('odtworz', 16)}${esc(cz)}</button>` : samo}
      ${w.wymagajSkanu && wielo ? (() => {
        const brakM = q.maszyny.filter(m => !zesk.has(m));
        return `<div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${pole(brakM.length > 0, q.maszyny.length > 1 ? 'Skan QR maszyn' : 'Skan QR maszyny')}</span>
        <p class="hala-zlecenie-skan">${q.maszyny.map(m => `<span class="hala-krok-wymogu ${zesk.has(m) ? 'ok' : ''}">${zesk.has(m) ? znakHtml('✓') : '○'} ${esc(nazwaM(m))}</span>`).join(' ')}</p>
        ${brakM.length ? `<button type="button" class="hala-zlecenie-zdjecie brak" data-akcja="pozycja-skan">${ikona('skan', 16)}Zeskanuj QR: ${esc(brakM.map(nazwaM).join(', '))}</button>`
          : `<p class="slaby">Wszystkie zeskanowane${q.wymagajZdjecia || q.wymagajNotatki ? '.' : ' — pozycja odhaczy się sama (do minuty).'}</p>`}</div>`; })()
      : w.wymagajSkanu ? `<div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${pole(!f.skan, q.czynnosc === 'obchod' && !q.maszyna ? 'Skan QR maszyny na linii' : 'Skan QR maszyny')}</span>
        ${f.skan ? `<p class="hala-zlecenie-skan"><span class="hala-krok-wymogu ok">${znakHtml('✓')} ${esc(nazwaM(f.skan))}</span></p>`
                 : `<button type="button" class="hala-zlecenie-zdjecie brak" data-akcja="pozycja-skan">${ikona('skan', 16)}Zeskanuj QR${q.maszyna ? `: ${esc(nazwaM(q.maszyna))}` : ''}</button>`}</div>` : ''}
      ${w.wymagajWz ? `<p class="hala-pozycja-wz" data-pozycja-wz-napis>${ikona('dokument', 16)}WZ (zdjęcie lub plik) <span class="slaby">(${brakWz ? 'wymagane — sam numer nie wystarczy' : 'jest'})</span></p>` : ''}
      <div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${w.wymagajWz ? 'Zdjęcie lub plik WZ' : pole(w.wymagajZdjecia && !f.pliki.length, 'Zdjęcie')}</span>
        <div class="hala-zlecenie-miniatury">${f.pliki.map((p, i) => p.plik
          ? `<span class="hala-zlecenie-miniatura plik" title="${esc(p.nazwa || 'Plik')}">${ikona('dokument', 24)}<span>${esc(p.nazwa || 'Plik')}</span></span>`
          : `<span class="hala-zlecenie-miniatura"><img src="${esc(p.url)}" alt="Zdjęcie ${i + 1}"></span>`).join('')}
          ${f.pliki.length < MAKS_ZDJEC ? `<label class="hala-zlecenie-zdjecie ${(w.wymagajZdjecia && !f.pliki.length) || brakWz ? 'brak' : ''}" data-pozycja-zdjecie-przycisk>${ikona('aparat')}${f.pliki.length ? 'Jeszcze jedno' : 'Dodaj zdjęcie'}
            <input type="file" accept="image/*" capture="environment" multiple data-pozycja-zdjecie hidden></label>` : ''}
          ${w.wymagajWz && f.pliki.length < MAKS_ZDJEC ? `<label class="hala-zlecenie-zdjecie ${brakWz ? 'brak' : ''}" data-pozycja-plik-przycisk>${ikona('dokument')}Dodaj plik (PDF, skan)
            <input type="file" data-pozycja-plik hidden></label>` : ''}</div>${f.dodaje ? '<p class="slaby" role="status">Dodaję pliki…</p>' : ''}</div>
      ${w.wymagajWz ? `<label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Numer WZ <span class="slaby">(nieobowiązkowy)</span></span>
        <input type="text" data-pozycja-wz maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="np. WZ 1531/12/2026" value="${esc(f.numerWz || '')}"></label>` : ''}
      <label class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">${pole(w.wymagajNotatki, 'Notatka')}${w.bezPominiecia ? '' : ' <span class="slaby">— przy „Pomiń” to powód</span>'}</span>
        <textarea data-pozycja-pole rows="2" maxlength="1000" placeholder="Co zrobione, co zauważone">${esc(f.tekst)}</textarea></label>
      <p class="hala-zlecenie-brakuje" data-pozycja-brakuje ${brak.length ? '' : 'hidden'}>${esc(tekstBraku(brak))}</p>
      <p class="hala-zlecenie-blad" ${f.blad ? '' : 'hidden'}>${esc(f.blad || '')}</p>
      <div class="hala-zlecenie-akcje">
        <button type="button" data-akcja="pozycja-zamknij">Anuluj</button>
        ${q.stan === 'pominieta' || w.bezPominiecia ? '' : '<button type="button" data-akcja="pozycja-pomin">Pomiń</button>'}
        <button type="button" class="zielony" data-akcja="pozycja-odhacz" ${brak.length || f.wysyla || f.dodaje ? 'disabled' : ''}>${ikona('haczyk', 16)}Odhacz</button>
      </div></div>`;
  }

  function odswiezPozycje(el, f) {
    const brak = brakuje(f.wymagania, { rodzaj: 'wykonane', tekst: f.tekst, pliki: f.pliki, skan: f.skan, numerWz: f.numerWz });
    const b = el.querySelector('.hala-pozycja-panel [data-akcja="pozycja-odhacz"]');
    const p = el.querySelector('.hala-pozycja-panel [data-pozycja-brakuje]');
    if (b) b.disabled = !!brak.length || !!f.wysyla || !!f.dodaje;
    if (p) { p.textContent = tekstBraku(brak); p.hidden = !brak.length; }
    // 1.52.0: numer WZ nie zdejmuje już czerwieni — „wymagane” znika dopiero po zdjęciu albo pliku WZ (bez przerysowania, kursor zostaje).
    if (f.wymagania && f.wymagania.wymagajWz) {
      const brakWz = !f.pliki.length;
      for (const z of el.querySelectorAll('.hala-pozycja-panel [data-pozycja-zdjecie-przycisk], .hala-pozycja-panel [data-pozycja-plik-przycisk]')) z.classList.toggle('brak', brakWz);
      const n = el.querySelector('.hala-pozycja-panel [data-pozycja-wz-napis] .slaby');
      if (n) n.textContent = `(${brakWz ? 'wymagane — sam numer nie wystarczy' : 'jest'})`;
    }
  }

  /* Wszystkie pozycje wykonane albo pominięte → „Zrobione” idzie samo (bez drugiego dotknięcia). Gdy ostatnią pozycję
     odhaczy czynność w hubie (próba, przegląd), checklistę zamyka hub (zamknij_checklisty). */
  async function zakonczJesliGotowe(hala, id) {
    const z = hala.obiekt('zlecenie', id);
    const H = global.Hala;
    if (!z || !H || !H.postepPozycji || !(DO_ZROBIENIA.has(z.status) || z.status === 'przepadlo')) return false;
    if (!H.postepPozycji(z.dane || {}).pelne) return false;
    await hala.zapisz('zlecenie.wykonane', id, {});
    reakcja(hala, id);
    return true;
  }

  /* Etap 6c: czynność odwracalna (Przyjmuję, Zrobione) z paskiem „Cofnij” (dzialania.js); bez dzialania.js — zwykły zapis. */
  function zCofnieciem(hala, typ, id, dane, o) {
    const DZ = global.HalaDzialania;
    if (!DZ || !DZ.zapiszZCofnieciem) return hala.zapisz(typ, id, dane);
    return DZ.zapiszZCofnieciem(hala, typ, id, dane, { komunikat: o && o.komunikat, cofnieto: o && o.komunikat });
  }

  /* D77: reakcja kierownika po „Zrobione” tej osoby — 👍 „Dobra robota!” albo 🙄 „No, w końcu!” (reakcje.js). */
  function reakcja(hala, id) {
    try { if (global.HalaReakcje) global.HalaReakcje.poZrobieniu(hala, id); } catch (e) { /* reakcja nie może zepsuć zapisu */ }
  }

  /* Karta zlecenia z otwartą pozycją — GK Produkcja otwiera tak pozycję z wymaganym zdjęciem albo notatką z ekranu Zmiana. */
  function otworzPozycje(el, hala, opcje, id, pozycja) {
    const s = stan(el);
    const z = wiersze([hala.obiekt('zlecenie', id)].filter(Boolean), kontekst(hala, Object.assign({}, opcje, { moje: null, zostaw: id })))[0];
    const q = z && z.pozycje.find(x => x.id === pozycja);
    zwolnij(s.poz);
    s.poz = q ? { id, pozycja, tekst: '', pliki: [], skan: null, blad: null, wysyla: false, pracownicy: hala.pracownicy,
                  wymagania: wymaganiaPozycji(q, z, hala.slowniki) } : null;
    rysuj(el, hala, opcje);
    const art = el.querySelector(`[data-id="${CSS && CSS.escape ? CSS.escape(id) : id}"]`);
    if (art && art.scrollIntoView) art.scrollIntoView({ block: 'center' });
  }

  /* Odhaczenie pozycji z aplikacji (GK Produkcja po formularzu obsady, próby, BHP, przekazania). */
  async function odhaczPozycje(hala, id, pozycja, dane) {
    const zd = await hala.zapisz('zlecenie.pozycja_wykonana', id, Object.assign({ pozycja }, dane || {}));
    const koniec = await zakonczJesliGotowe(hala, id);
    return { zd, koniec };
  }

  async function akcjaPozycji(b, el, hala, o, id) {
    const s = stan(el);
    const a = b.dataset.akcja;
    const z = wiersze([hala.obiekt('zlecenie', id)].filter(Boolean), kontekst(hala, Object.assign({}, o, { moje: null, zostaw: id })))[0];
    if (!z) return;
    const pid = a === 'pozycja' ? b.dataset.pozycja : s.poz && s.poz.id === id ? s.poz.pozycja : null;
    const q = z.pozycje.find(x => x.id === pid);
    if (a === 'pozycja') {
      if (s.poz && s.poz.id === id && s.poz.pozycja === pid) { zwolnij(s.poz); s.poz = null; return rysuj(el, hala, o); }
      zwolnij(s.poz);
      s.poz = q ? { id, pozycja: pid, tekst: '', pliki: [], skan: null, blad: null, wysyla: false, pracownicy: hala.pracownicy,
                    wymagania: wymaganiaPozycji(q, z, hala.slowniki) } : null;
      return rysuj(el, hala, o);
    }
    if (!q || !s.poz) return;
    const f = s.poz;
    if (a === 'pozycja-zamknij') { zwolnij(f); s.poz = null; return rysuj(el, hala, o); }
    if (a === 'pozycja-cofnij') {
      await hala.zapisz('zlecenie.pozycja_cofnieta', id, { pozycja: q.id });
      s.poz = null; s.info = `Cofnięto: ${q.nazwa}`;
      return rysuj(el, hala, o);
    }
    if (a === 'pozycja-rcp') {
      zwolnij(f); s.poz = null; rysuj(el, hala, o);
      return o.rcp ? o.rcp() : (global.location.hash = '#rcp');
    }
    if (a === 'pozycja-czynnosc' && o.czynnosc && o.czynnosc.wykonaj) {
      zwolnij(f); s.poz = null; rysuj(el, hala, o);
      return o.czynnosc.wykonaj(z, q);
    }
    if (a === 'pozycja-skan') {
      if (!global.HalaSkaner || !global.Hala) { f.blad = 'Brak skanera. Odśwież aplikację.'; return rysuj(el, hala, o); }
      const wielo = q.czynnosc !== 'obchod' && q.maszyny.length > 0;
      const zesk = new Set([].concat(q.skany || [], f.wymagania.juz.skany || []));
      const doSk = wielo ? q.maszyny.filter(m => !zesk.has(m)) : f.wymagania.doSkanu;
      const tekst = await global.HalaSkaner.skanuj({ tytul: `Zeskanuj QR: ${q.nazwa}`, podpowiedz: 'Naklejka z kodem na maszynie' });
      if (s.poz !== f || tekst === null || tekst === undefined) return;
      const w = skanMaszyny(tekst, wielo ? q.maszyny : doSk, hala.slowniki, global.Hala.odczytajKod);
      if (wielo) {
        // Skan od razu jako krok pozycji — hub odhacza ją sam, gdy zeskanowano wszystkie maszyny (zalicz_skanami).
        if (w.kod && zesk.has(w.kod)) { f.blad = 'Ta maszyna jest już zeskanowana.'; return rysuj(el, hala, o); }
        if (w.kod) {
          try {
            await dopiszPostep(hala, id, { skan: w.kod, pozycja: q.id });
            f.wymagania.juz.skany = [...new Set([...zesk, w.kod])];
            f.blad = null;
            s.info = `Zeskanowano ${((((hala.slowniki || {}).maszyny || {})[w.kod] || {}).nazwa || w.kod)} — zapisane w pozycji`;
          } catch (e) { f.blad = (e && e.message) || 'Nie udało się zapisać skanu. Spróbuj jeszcze raz.'; }
        } else f.blad = w.blad || null;
        return rysuj(el, hala, o);
      }
      f.skan = w.kod || f.skan; f.blad = w.blad || null;
      return rysuj(el, hala, o);
    }
    if (a === 'pozycja-pomin') {
      const powod = f.tekst.trim();
      if (!powod) { f.blad = 'Napisz w notatce, dlaczego pomijasz — kierownik to zobaczy.'; return rysuj(el, hala, o); }
      await hala.zapisz('zlecenie.pozycja_pominieta', id, { pozycja: q.id, powod });
      zwolnij(f); s.poz = null;
      s.info = (await zakonczJesliGotowe(hala, id)) ? 'Zadanie cykliczne skończone — wysłane do kierownika' : `Pominięto: ${q.nazwa}`;
      return rysuj(el, hala, o);
    }
    if (a === 'pozycja-odhacz') {
      if (f.dodaje) { f.blad = 'Poczekaj chwilę — zdjęcia jeszcze się dodają.'; return rysuj(el, hala, o); }
      const brak = brakuje(f.wymagania, { rodzaj: 'wykonane', tekst: f.tekst, pliki: f.pliki, skan: f.skan, numerWz: f.numerWz });
      if (brak.length) { f.blad = tekstBraku(brak); return rysuj(el, hala, o); }
      if (f.wysyla) return;
      f.wysyla = true; b.disabled = true;
      try {
        const dane = {};
        if (f.tekst.trim()) dane.uwagi = f.tekst.trim();
        // Właściciel 2026-12-09: checklisty bez „Pilne” — pracownicy zaznaczali je przy zwykłym odhaczaniu („Ok”, „Bez uwag”).
        const zdjecia = [];
        for (const p of f.pliki) if (!p.plik) zdjecia.push(p.id);  // zdjęcia już są w kolejce telefonu (dodajZdjeciaDoFormularza)
        if (zdjecia.length) dane.zdjecia = zdjecia;
        const zal = zalacznikiFormularza(f);                       // 1.52.0: pliki WZ (PDF, skan…) — też już w kolejce telefonu
        if (zal.length) dane.zalaczniki = zal;
        if (f.skan) dane.skan = f.skan;
        if (f.wymagania.wymagajWz && numerWz(f.numerWz)) dane.numer_wz = numerWz(f.numerWz);
        const w = await odhaczPozycje(hala, id, q.id, dane);
        zwolnij(f); s.poz = null;
        s.info = w.koniec ? (z.bezOdbioru ? 'Zadanie zrobione — zamknie się samo, bez odbioru' : 'Zadanie cykliczne skończone — wysłane do kierownika') : `Odhaczone: ${q.nazwa}`;
      } catch (e) { f.wysyla = false; f.blad = (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'; }
      return rysuj(el, hala, o);
    }
  }

  /* D56: skan maszyny z przycisku „▣ Skanuj” (menu → Wykonaj zadanie) zapisany od razu jako krok zlecenia. */
  async function zaliczSkan(hala, id, maszyna) {
    const z = hala.obiekt('zlecenie', id);
    if (!z) return 'Tego zadania już nie ma.';
    const d = z.dane || {};
    const teraz = hala.teraz();
    if (Date.parse(d.od) > teraz) return `To zadanie zaczyna się o ${godzinaLok(d.od)} — skan nie został zapisany.`;
    if (maszynyZlecenia(d).includes(maszyna) && !(juzZrobione(d).skany || []).includes(maszyna)) await dopiszPostep(hala, id, { skan: maszyna });
    // Checklista (2026-10-26): skan zalicza tę maszynę w każdej niezrobionej pozycji, która jej wymaga — hub odhaczy
    // pozycję sam, gdy zeskanowano wszystkie jej maszyny.
    let pozycji = 0;
    for (const p of d.pozycje || []) {
      if (!p || !p.id || p.wymagaj_skanu !== true || p.czynnosc || (d.wykonane || {})[p.id] || (d.pominiete || {})[p.id]) continue;
      if (p.od && Date.parse(p.od) > teraz) continue;                        // przed godziną „od” serwer odrzuciłby skan
      if (!maszynyPozycji(p).includes(maszyna) || skanyPozycji(d, p.id).includes(maszyna)) continue;
      await dopiszPostep(hala, id, { skan: maszyna, pozycja: p.id });
      pozycji += 1;
    }
    return pozycji ? `Zeskanowano maszynę w ${pozycji === 1 ? 'pozycji' : 'pozycjach'} zadania cyklicznego „${d.tytul || ''}” — serwer odhaczy je, gdy będą wszystkie maszyny`
      : `Zapisane w zadaniu „${d.tytul || ''}” — dokończ je na ekranie Zadań`;
  }

  /* D55: moje zgłoszenia nieprawidłowości i odłożone narzędzia z ostatnich 7 dni — z odpowiedzią kierownika. */
  function mojeZgloszenia(hala, ja, opcjeZgloszen) {
    if (!ja) return [];
    const teraz = hala.teraz(), od = teraz - 7 * DOBA_MS;
    const obiekty = typ => { try { return hala.obiekty(typ) || []; } catch (e) { return []; } };
    const wynik = [];
    for (const g of obiekty('zgloszenie')) {
      const d = g.dane || {};
      if (d.zglosil !== ja || Date.parse(d.czas_zgloszenia) < od) continue;
      wynik.push({ typ: 'zgloszenie', id: g.id, tytul: d.tytul || '', czas: d.czas_zgloszenia, status: g.etykieta || g.status,
                   klasa: g.status === 'przyjete' ? 'ok' : g.status === 'odrzucone' ? 'alarm' : 'info',
                   odpowiedz: g.status === 'odrzucone' ? `Kierownik zakładu: ${d.powod_odrzucenia || ''}` : d.uwagi_przyjecia ? `Kierownik zakładu: ${d.uwagi_przyjecia}` : '' });
    }
    for (const n of obiekty('narzedzia')) {
      const d = n.dane || {};
      if (d.odlozyl !== ja || Date.parse(d.czas_odlozenia) < od) continue;
      wynik.push({ typ: 'narzedzia', id: n.id, tytul: `Narzędzia: ${d.co || ''}`, czas: d.czas_odlozenia, status: n.etykieta || n.status,
                   klasa: n.status === 'odebrane' ? 'ok' : 'info', odpowiedz: '' });
    }
    return wynik.sort((a, b) => String(b.czas).localeCompare(String(a.czas))).slice(0, 8);
  }

  /* ---------------------------------------------------------------- „Zamknąć zmianę?” (kontrakt 1.33.0)

     Właściciel 2026-11-20: „jeśli ktoś nie skończył całej checklisty i jego zmiana się kończy, powinien dostać zapytanie: zamknąć
     zmianę?”. Na `pytanie_min` (15) minut przed końcem zmiany osoba, która PRZYJĘŁA checklistę i nie zrobiła wszystkich pozycji,
     dostaje okno (a hub — jedno powiadomienie push, zapytaj_o_zamkniecie_zmiany). Dwie odpowiedzi:
       „Zamknij z tym, co jest” — zlecenie.wykonane z `niewykonane` (hub wylicza listę, pilnuje osoby i okna czasu): niewykonane pozycje
         zostają NIEWYKONANE (nie przechodzą na następną zmianę), zlecenie idzie do kierownika z adnotacją o brakach;
       „Wracam dokończyć” — okno znika, zadanie zostaje (do końca zmiany można zamknąć z karty). Bez odpowiedzi zadanie przepada jak dotąd.
     Okno pamięta „Wracam” w pamięci strony (po odświeżeniu zapyta jeszcze raz — lepiej dwa razy niż wcale). */
  const odlozone = new WeakMap();                                  // hala → Set kluczy `${id}|${przyjal}`
  const kluczPytania = z => `${z.id}|${(z.dane || {}).przyjal}`;
  // „Wracam dokończyć” pamiętamy także po odświeżeniu strony (localStorage, klucz hala.zamkniecie.<zlecenie>|<osoba> = czas w ms):
  // to samo pytanie nie wraca częściej niż raz na ODLOZENIE_MS. Pamięć niedostępna (tryb prywatny) — zostaje pamięć strony.
  const ODLOZENIE_MS = 5 * 60000;
  const czytajOdlozenie = k => { try { return Number(global.localStorage.getItem('hala.zamkniecie.' + k)) || 0; } catch (e) { return 0; } };
  const odloz = (hala, zl, teraz) => {
    let m = odlozone.get(hala); if (!m) { m = new Map(); odlozone.set(hala, m); }
    const k = kluczPytania(zl), t = typeof teraz === 'number' ? teraz : Date.now();
    m.set(k, t);
    try { global.localStorage.setItem('hala.zamkniecie.' + k, String(t)); } catch (e) { /* pełna albo wyłączona pamięć — trudno */ }
  };
  // Zestaw z `has(klucz)` dla doZamkniecia: odłożone mniej niż 5 min temu (w pamięci strony albo w localStorage).
  const odlozoneTeraz = (hala, teraz) => ({ has: k => {
    const m = odlozone.get(hala), t = Math.max((m && m.get(k)) || 0, czytajOdlozenie(k));
    return t > 0 && teraz - t < ODLOZENIE_MS;
  } });

  /* Zlecenia, o które trzeba zapytać TĘ osobę teraz (czysta funkcja — testy). */
  function doZamkniecia(lista, { ja, teraz, H, minuty, odlozone: odl }) {
    if (!ja || !H || !H.oknoZamknieciaZmiany) return [];
    return (lista || []).filter(z => z && z.aktywny !== false && (z.dane || {}).przyjal === ja && !(odl && odl.has(kluczPytania(z)))
      && H.oknoZamknieciaZmiany(z, teraz, minuty));
  }

  /* Okno pytania o JEDNO zlecenie. Zwraca Promise<'zamknieto'|'wracam'|'brak'>. */
  function zapytajOZamknieciu(hala, id, o) {
    o = o || {};
    const doc = global.document, H = global.Hala;
    const zl = hala.obiekt('zlecenie', id);
    if (!doc || !zl || !H) return Promise.resolve('brak');
    const d = zl.dane || {};
    const brak = H.pozycjeBezWykonania(d), wszystkie = (d.pozycje || []).filter(p => p && p.id).length;
    if (!brak.length) return Promise.resolve('brak');
    const nazwy = (d.pozycje || []).filter(p => p && brak.includes(p.id)).map(p => p.nazwa || p.id);
    const koniec = Date.parse(d.wazne_do), l = !isNaN(koniec) && H.lokalny ? H.lokalny(koniec) : null;
    const godzina = l ? `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}` : '';
    let dlg = doc.getElementById('hala-zamkniecie-okno');
    if (!dlg) { dlg = doc.createElement('dialog'); dlg.id = 'hala-zamkniecie-okno'; dlg.className = 'hala-okno hala-zamkniecie'; doc.body.appendChild(dlg); }
    if (dlg.open) dlg.close();
    dlg.innerHTML = `<form method="dialog">
      <h2>Zamknąć zmianę?</h2>
      <p class="hala-zamkniecie-tytul"><b>${esc(d.tytul || 'Zadanie cykliczne')}</b>: ${wszystkie - brak.length}/${wszystkie} — nie skończone</p>
      <p class="hala-okno-opis">${godzina ? `Zmiana kończy się o ${esc(godzina)}. ` : ''}Niewykonane pozycje nie przejdą na następną zmianę — kierownik zobaczy, ile zrobiono i czego brakuje.</p>
      <ul class="hala-zamkniecie-lista">${nazwy.slice(0, 5).map(n => `<li>${esc(n)}</li>`).join('')}${nazwy.length > 5 ? `<li class="slaby">+${nazwy.length - 5} więcej</li>` : ''}</ul>
      <p class="hala-okno-blad" data-blad hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-wracam>Wracam dokończyć</button>
        <button type="button" class="glowny" data-zamknij-zmiane>Zamknij z tym, co jest</button></div></form>`;
    return new Promise(resolve => {
      const zgas = wynik => { dlg.oncancel = null; if (dlg.open) dlg.close(); resolve(wynik); };
      dlg.querySelector('[data-wracam]').addEventListener('click', () => { odloz(hala, zl, hala.teraz()); zgas('wracam'); });
      dlg.querySelector('[data-zamknij-zmiane]').addEventListener('click', async ev => {
        const b = ev.currentTarget, blad = dlg.querySelector('[data-blad]');
        b.disabled = true;
        try {
          const dane = { niewykonane: brak, uwagi: `Zamknięte przy końcu zmiany: ${wszystkie - brak.length} z ${wszystkie} pozycji, niewykonane: ${brak.length}.` };
          // komunikat MUSI być funkcją: zCofnieciem podaje go pasku „Cofnij” jako komunikat i cofnieto (tekst rzucał TypeError po „Cofnij”).
          await zCofnieciem(hala, 'zlecenie.wykonane', id, dane, { komunikat: typeof o.komunikat === 'function' ? o.komunikat : null });
          if (o.komunikat) o.komunikat('Zmiana zamknięta — niewykonane pozycje zostały u kierownika');
          zgas('zamknieto');
        } catch (e) {
          b.disabled = false; blad.textContent = (e && e.message) || 'Nie udało się zamknąć. Spróbuj jeszcze raz.'; blad.hidden = false;
        }
      });
      // Esc = „Wracam dokończyć”: niczego nie zamykamy po cichu. Przypisanie (nie addEventListener): okno jest wspólne, a słuchacz
      // dokładany przy każdym pytaniu zostawał po zamknięciu przyciskiem i Esc w następnym oknie odkładał też dawne zlecenia.
      dlg.oncancel = () => { odloz(hala, zl, hala.teraz()); resolve('wracam'); };
      dlg.showModal();
    });
  }

  /* Pilnuje okna czasu: przy starcie, po zmianie zleceń, po powrocie do karty i co ok. 30 s (czas mija bez zdarzeń). Jedno okno naraz. */
  const pilnowane = new WeakSet();
  function pilnujZamkniecia(hala, opcje) {
    if (!hala || pilnowane.has(hala) || !global.document) return;
    pilnowane.add(hala);
    let zajete = false, zegar = null;
    const przejrzyj = async () => {
      if (zajete) return;
      const doc = global.document;
      if (doc.visibilityState && doc.visibilityState !== 'visible') return;      // karta w tle: pytanie czeka, nic nie przepada
      if (!hala.zalogowany || !hala.zalogowany() || !hala.pracownik) return;
      const H = global.Hala;
      const lista = doZamkniecia(hala.obiekty('zlecenie'), { ja: hala.pracownik.id, teraz: hala.teraz(), H, odlozone: odlozoneTeraz(hala, hala.teraz()),
                                                            minuty: H && H.minutyPytaniaZamkniecia ? H.minutyPytaniaZamkniecia((hala.kontrakt || {}).stale) : undefined });
      if (!lista.length) return;
      zajete = true;
      try { await zapytajOZamknieciu(hala, lista[0].id, { komunikat: (opcje && opcje.komunikat) || null }); } finally { zajete = false; }
      setTimeout(przejrzyj, 400);                                                // kolejne zlecenie, jeśli jest
    };
    const pozniej = () => { clearTimeout(zegar); zegar = setTimeout(przejrzyj, 800); };
    hala.na('sesja', pozniej);
    hala.na('zmiana', ({ typ }) => { if (typ === 'zlecenie' || typ === '*') pozniej(); });
    if (global.document.addEventListener) global.document.addEventListener('visibilitychange', pozniej);
    setInterval(przejrzyj, 30000);
    pozniej();
  }

  /* Nowe zlecenie dla mnie (mój dział, moja linia) — raz na zlecenie, nie po starcie ani po zalogowaniu
     (to, co już było, człowiek zobaczy na liście). opcje() — funkcja, bo linia lidera może się zmienić.
     Zlecenie ZWRÓCONE przez kierownika (zlecenie.zwrocone → znowu „nowe”, nowy czas_zwrotu) też woła fn — drugi argument
     { zwrot: true, uwagi }; wcześniej znane id milczało i dział nie wiedział, że robota wróciła (hub nie wysyła za nie pusha). */
  function sledz(hala, opcje, fn, dzwieki) {
    // D55: dwa dźwięki (awaria i pilne zadanie) w każdej aplikacji działu. UR gra awarie sam (pasek dźwięku, paczki
    // powiadomień) — przekazuje { awarie: false }.
    if (global.HalaDzwieki) global.HalaDzwieki.sledz(hala, Object.assign({ awarie: true, zlecenia: opcje }, dzwieki));
    // D77: reakcje kierownika (zwrot, niewykonane) — każda aplikacja działu śledzi zlecenia tędy, więc i reakcje.
    if (global.HalaReakcje) global.HalaReakcje.sledz(hala);
    // 1.33.0: „Zamknąć zmianę?” — pytanie 15 min przed końcem zmiany dla osoby z niepełną, przyjętą checklistą (też tędy, bez zmian w aplikacjach).
    pilnujZamkniecia(hala, { komunikat: dzwieki && dzwieki.komunikat });
    // id → { zwrot: czas_zwrotu, przekazanie: czas_przekazania }, które już widzieliśmy. D76: przekazanie przez kierownika
    // działu to dla nowej osoby nowe zadanie — mówimy o nim jak o zwrocie (obiekt znany, zmienił się jeden znacznik).
    const znane = new Map();
    const znacznik = z => { const d = (z && z.dane) || {}; return { zwrot: d.czas_zwrotu || null, przekazanie: d.czas_przekazania || null }; };
    // Zaplanowanego (D47) nie zapamiętujemy jako znanego: gdy hub je zleci, dział ma dostać „Nowe zlecenie” jak przy każdym nowym.
    const dopisz = () => { for (const z of hala.obiekty('zlecenie')) if (z.status !== 'zaplanowane') znane.set(z.id, znacznik(z)); };
    const zapamietaj = () => { znane.clear(); dopisz(); };
    hala.na('sesja', zapamietaj);
    hala.na('zmiana', ({ typ, id, obiekt }) => {
      if (typ === '*') { dopisz(); return; }
      if (typ !== 'zlecenie' || !obiekt || obiekt.status === 'zaplanowane') return;
      const byl = znane.get(id), teraz = znacznik(obiekt);
      const zwrocone = !!byl && !!teraz.zwrot && teraz.zwrot !== byl.zwrot;
      const przekazane = !!byl && !!teraz.przekazanie && teraz.przekazanie !== byl.przekazanie;
      if (byl && !zwrocone && !przekazane) return;
      znane.set(id, teraz);
      const o = opcje(), d = obiekt.dane || {};
      if (przekazane && !zwrocone && d.wykonawca !== (hala.pracownik && hala.pracownik.id)) return;   // komuś innemu
      if (obiekt.status === 'nowe' && !obiekt._oczekuje && !przepadlo(obiekt, hala.teraz()) && d.dzial === o.dzial
          && naLinii(d, o) && widoczneDla(d, kontekst(hala, {}))) {
        const info = zwrocone ? { zwrot: true, uwagi: d.uwagi_zwrotu || '' }
          : przekazane ? { zwrot: false, przekazane: true, uwagi: d.uwagi_przekazania || '' } : { zwrot: false };
        // Okno dzwonka „Powiadomienia” (2026-12-10): to samo, co aplikacja pokazuje komunikatem, zostaje na liście przez 3 dni.
        if (global.HalaKonto && global.HalaKonto.dodajPowiadomienie) {
          global.HalaKonto.dodajPowiadomienie(hala, { klucz: `zlecenie|${id}|${teraz.zwrot || ''}|${teraz.przekazanie || ''}`, rodzaj: 'zlecenie',
            tytul: zwrocone ? 'Zadanie wróciło od kierownika' : przekazane ? 'Przekazano Ci zadanie' : 'Nowe zadanie', tresc: d.tytul || '',
            adres: 'zlecenia', id, pilne: d.priorytet === 'pilne' });
        }
        fn(obiekt, info);
      }
    });
    zapamietaj();
  }

  /* Jeden tekst komunikatu dla Lidera, UR i KJ (drugi argument `sledz`): zwrócone przez kierownika zlecenie nie jest
     „nowe” — dział ma wiedzieć, że wróciło, i dostać uwagę kierownika. */
  function opisPowiadomienia(z, o) {
    const tytul = ((z && z.dane) || {}).tytul || '';
    if (o && o.przekazane) return `Przekazano Ci zadanie: ${tytul}` + (o.uwagi ? ` — ${o.uwagi}` : '');
    if (!(o && o.zwrot)) return `Nowe zadanie od kierownika: ${tytul}`;
    return `Zadanie wróciło od kierownika: ${tytul}` + (o.uwagi ? ` — ${o.uwagi}` : '');
  }

  /* Właściciel 2026-12-09: kto przyjmuje checklistę, a poprzednią TAKĄ SAMĄ (ten sam tytuł i dział), którą sam przyjął, zostawił
     z nieodhaczonymi pozycjami (pominięte z powodem też się liczą), dostaje duże okno z jednym „Ok”. Tylko komunikat — nic się nie
     zapisuje na serwerze. Telefon zna zakończone zlecenia z okna dni aplikacji (GK Produkcja 3 dni, UR i KJ 30) — starszej nie widzi
     i wtedy okna nie ma. Poprzednia, która jeszcze trwa (zmiana się nie skończyła), się nie liczy. */
  // Łagodniejsze brzmienie — zdanie właściciela z 2026-12-09 (wieczór).
  const TEKST_POPRZEDNIEJ = 'Ostatnim razem nie zostały wykonane wszystkie zadania. Dziś spróbuj zrobić wszystkie — liczy się to w podsumowaniu miesiąca.';
  function poprzedniaNiepelna(lista, z, ja, teraz) {
    const d = (z && z.dane) || {};
    if (!ja || !(d.pozycje || []).length) return null;
    const czas = x => Date.parse((x && x.utworzono) || '') || 0;
    const t0 = czas(z), now = teraz === undefined ? Date.now() : teraz;
    const poprz = (lista || []).filter(x => x && x.id !== z.id && x.status !== 'anulowane' && x.dane && (x.dane.pozycje || []).length
        && x.dane.tytul === d.tytul && x.dane.dzial === d.dzial && x.dane.przyjal === ja && czas(x) && czas(x) < t0)
      .sort((a, b) => czas(b) - czas(a))[0];
    if (!poprz) return null;
    const wd = Date.parse(poprz.dane.wazne_do || '');
    if (DO_ZROBIENIA.has(poprz.status) && !(wd && wd <= now)) return null;      // jeszcze trwa
    const zrobione = poprz.dane.wykonane || {};
    const brak = poprz.dane.pozycje.filter(p => p && p.id && !zrobione[p.id]);
    return brak.length ? { id: poprz.id, brak: brak.map(p => p.nazwa || p.id) } : null;
  }
  function ostrzezPoprzednia(hala, ids) {
    try {
      const ja = hala && hala.pracownik && hala.pracownik.id;
      const lista = hala.obiekty('zlecenie') || [];
      const jest = (ids || []).some(id => poprzedniaNiepelna(lista, hala.obiekt('zlecenie', id), ja));
      if (!jest || !global.document) return false;
      let d = global.document.getElementById('hala-ostrzezenie-poprzedniej');
      if (!d) {
        d = global.document.createElement('dialog');
        d.id = 'hala-ostrzezenie-poprzedniej';
        d.className = 'hala-okno hala-ostrzezenie-poprzedniej';
        d.setAttribute('role', 'alertdialog');
        d.setAttribute('aria-labelledby', 'hala-ostrzezenie-tekst');
        d.addEventListener('cancel', ev => ev.preventDefault());        // tylko „Ok” zamyka (bez Esc / gestu wstecz)
        global.document.body.appendChild(d);
      }
      d.innerHTML = `<form method="dialog"><p id="hala-ostrzezenie-tekst">${ikona('ostrzezenie', 28)}<span>${esc(TEKST_POPRZEDNIEJ)}</span></p>
        <div class="hala-okno-przyciski"><button type="submit" class="glowny szeroki" value="ok">Ok</button></div></form>`;
      if (d.open) d.close();
      d.showModal();
      const ok = d.querySelector('button'); if (ok && ok.focus) ok.focus();
      return true;
    } catch (e) { return false; }                                       // komunikat nie może zepsuć przyjęcia
  }

  /* Właściciel 2026-12-09: przy „Przyjmuję” checklisty pytanie, czy to dobre konto — z imieniem i nazwiskiem dużymi literami
     (magazynierzy zapominali się przelogować i przyjmowali checklistę na koncie kolegi z innej zmiany). „Tak, to ja” — przyjmuje;
     „Nie — zmień konto” — nic nie przyjmuje i uruchamia zwykłe „Wyloguj” aplikacji (#menu-wyloguj: pyta o niewysłane zapisy jak zawsze).
     Esc / gest wstecz = „Nie”, bez wylogowania. Bez okna (stara przeglądarka, brak osoby) — przyjmuje jak dotąd. */
  /* Audyt końcowy 18.12: zadanie z pozycjami to nie zawsze zadanie cykliczne — „WZ — Nr …” (bez odbioru) i „Załaduj auto” robi automat
     z GK Strefa Płyt; dla nich zdanie „Zadanie zostanie przyjęte…”. Bez zadania (Produkcja: przyjęcie checklisty zmiany) — cykliczne. */
  function rodzajDoPotwierdzenia(z) {
    const d = (z && z.dane) || {};
    return z && (d.bez_odbioru === true || zaladunekZadania(d)) ? 'Zadanie' : 'Zadanie cykliczne';
  }
  function potwierdzKonto(hala, zadanie) {
    const ja = (hala && hala.pracownik) || {};
    const kto = ja.nazwa || ja.id;
    if (!kto || !global.document || !global.document.createElement('dialog').showModal) return Promise.resolve(true);
    return new Promise(gotowe => {
      let d = global.document.getElementById('hala-dobre-konto');
      if (!d) {
        d = global.document.createElement('dialog');
        d.id = 'hala-dobre-konto';
        d.className = 'hala-okno hala-dobre-konto';
        d.setAttribute('aria-labelledby', 'hala-dobre-konto-tytul');
        global.document.body.appendChild(d);
      }
      d.innerHTML = `<form method="dialog"><h2 id="hala-dobre-konto-tytul">Czy na pewno jesteś zalogowany na dobrym koncie?</h2>
        <p class="hala-dobre-konto-kto">${ikona('osoba', 28)}<span>${esc(kto)}</span></p>
        <p class="hala-okno-opis">${rodzajDoPotwierdzenia(zadanie)} zostanie przyjęte na to konto. Jeśli to nie Ty — zmień konto.</p>
        <div class="hala-okno-przyciski"><button type="submit" value="nie">Nie — zmień konto</button><button type="submit" class="glowny" value="tak">Tak, to ja</button></div></form>`;
      d.addEventListener('close', () => {
        const wynik = d.returnValue;
        d.returnValue = '';
        if (wynik === 'nie') { const w = global.document.getElementById('menu-wyloguj'); if (w) w.click(); }
        gotowe(wynik === 'tak');
      }, { once: true });
      if (d.open) d.close();
      d.returnValue = '';
      d.showModal();
      const tak = d.querySelector('button.glowny'); if (tak && tak.focus) tak.focus();
    });
  }

  // ------------------------------------------------------------ „Załaduj auto” (właściciel 17.12, wydanie 4)

  /* Zadanie Magazynu „Załaduj auto”, które hub zrobił z migawki GK Strefa Płyt — rozpoznajemy je po ŹRÓDLE (zrodlo.program 'trasy' +
     zaladunek), nie po tytule (kierownik może tytuł zmienić). null — zwykłe zadanie. */
  function zaladunekZadania(d) {
    const zr = d && d.zrodlo;
    if (!zr || typeof zr !== 'object' || zr.program !== 'trasy' || zr.zaladunek !== true || !zr.trasa) return null;
    return { nr: String(zr.trasa), data: typeof zr.data === 'string' ? zr.data : '', auto: zr.auto || '', rejestracja: zr.rejestracja || '',
             wBazie: zr.w_bazie === true, poTrasie: typeof zr.po_trasie === 'boolean' ? zr.po_trasie : null,
             // 1.53.0: kierowca i transport wewnętrzny (zadanie wymaga pliku WZ; miejsca — nasze punkty z WZ od magazynu)
             kierowca: typeof zr.kierowca === 'string' ? zr.kierowca : '', wz: d.wymagaj_wz === true,
             wzMiejsca: Array.isArray(zr.wz_miejsca) ? zr.wz_miejsca.filter(x => typeof x === 'string' && x) : [] };
  }

  /* Treść okna „Auto czeka na załadunek” (tekst zaakceptowany przez właściciela 17.12): auto z rejestracją, co się stało (IKOL potwierdził
     auto w bazie — „wrócił do Rostarzewa”, bez IKOL-a — „zakończył poprzednią trasę”), zadanie z godziną i datą terminu, odesłanie do Spedycji.
     Audyt końcowy 18.12: bez IKOL-a i bez poprzedniej trasy tego auta (hub: zrodlo.po_trasie === false, pierwsza trasa auta) — „Auto … jest
     wolne — można ładować.”; zadania sprzed tego pola (po_trasie brak) — jak dotąd. */
  /* Termin „Załaduj auto” do okna: „, do 08:00, 18.12”; z `teraz` (decyzja właściciela 18.12: trasa na jutro ładuje się dzień wcześniej,
     termin z zadania — od 22.12 liczy go hub: godzinę przed wyjazdem albo koniec ostatniej zmiany Magazynu przed tą godziną) —
     „, do jutra 06:00” albo „, do 09:00” (dziś). Bez `teraz` — jak dotąd (data zawsze). Czysta funkcja. */
  function terminZaladunku(termin, H, teraz) {
    const ms = Date.parse(termin), l = !isNaN(ms) && H && H.lokalny ? H.lokalny(ms) : null;
    if (!l) return '';
    const dwa = n => String(n).padStart(2, '0');
    const godz = `${dwa(l.godz)}:${dwa(l.min)}`;
    if (typeof teraz === 'number' && !isNaN(teraz)) {
      const t = H.lokalny(teraz), dzien = x => Date.UTC(x.rok, x.miesiac - 1, x.dzien);
      const roznica = Math.round((dzien(l) - dzien(t)) / 86400000);
      if (roznica === 0) return `, do ${godz}`;
      if (roznica === 1) return `, do jutra ${godz}`;
    }
    return `, do ${godz}, ${dwa(l.dzien)}.${dwa(l.miesiac)}`;
  }

  function oknoZaladunku(z, H, teraz) {
    const s = zaladunekZadania((z && z.dane) || {});
    if (!s) return null;
    const auto = (s.auto || 'Auto') + (s.rejestracja ? ` (${s.rejestracja})` : '');
    // 1.53.0 (właściciel 18.12): szczegóły — Trasa nr, auto z rejestracją, kierowca, transport wewnętrzny i wymóg pliku WZ.
    // Przegląd 18.12 #8: „Trasa | Nr 3” (plakietka jak w Spedycji), nie „Trasa | nr 3”.
    const szczegoly = [['Trasa', `Nr ${s.nr}`], ['Auto', auto], s.kierowca ? ['Kierowca', s.kierowca] : null].filter(Boolean);
    return { tytul: 'Auto czeka na załadunek', spedycja: s,
             zdanie: s.wBazie ? `${auto} wrócił do Rostarzewa.` : s.poTrasie === false ? `${s.auto ? 'Auto ' + auto : auto} jest wolne — można ładować.`
               : `${auto} zakończył poprzednią trasę.`,
             zadanie: `Załaduj auto — Trasa nr ${s.nr}${s.wz ? ' · transport wewnętrzny' : ''}`,
             termin: terminZaladunku((z.dane || {}).termin, H, teraz), szczegoly,
             wz: s.wz ? `Transport wewnętrzny${s.wzMiejsca.length ? ` (${s.wzMiejsca.join(', ')})` : ''} — przy „Zrobione” dołącz zdjęcie albo plik WZ.` : '',
             wskazowka: 'Co i w jakiej kolejności załadować, zdjęcia WZ — w zakładce Spedycja.' };
  }

  /* Przegląd 18.12 #8 (decyzja właściciela): kilka aut czeka naraz — JEDNO okno „Czekają N auta” z listą (Nr trasy, auto, kierowca,
     termin, transport wewnętrzny), jedno „Rozumiem” potwierdza wszystkie z listy (każde id osobno, ten sam klucz pamięci co dotąd)
     i „Otwórz Spedycję”. Jedno auto — okno jak dotąd (oknoZaladunku). Czysta funkcja. */
  function liczbaAut(n) {
    return `${n} ${n === 1 ? 'auto' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'auta' : 'aut'}`;
  }
  function oknoZaladunkow(lista, H, teraz) {
    const wiersze = (lista || []).map(z => {
      const s = zaladunekZadania((z && z.dane) || {});
      if (!s) return null;
      return { id: z.id, nr: `Nr ${s.nr}`, auto: (s.auto || 'Auto') + (s.rejestracja ? ` (${s.rejestracja})` : ''), kierowca: s.kierowca,
               termin: terminZaladunku((z.dane || {}).termin, H, teraz).replace(/^, /, ''), wz: s.wz, spedycja: s };
    }).filter(Boolean);
    if (!wiersze.length) return null;
    const n = wiersze.length;
    return { tytul: `${n === 1 ? 'Czeka' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'Czekają' : 'Czeka'} ${liczbaAut(n)} na załadunek`,
             zdanie: `Masz ${n === 1 ? 'nowe zadanie' : 'nowe zadania'} do zrobienia — ${n === 1 ? 'auto' : 'każde auto'} osobno, ze zdjęciem ładunku.`,
             wiersze, spedycja: wiersze[0].spedycja,
             wskazowka: 'Co i w jakiej kolejności załadować, zdjęcia WZ — w zakładce Spedycja.' };
  }

  /* Czysta funkcja (testy): zadania „Załaduj auto”, o których okno ma powiedzieć TEJ osobie — nowe (nikt jeszcze nie wziął), jej dział
     i linia (ta sama reguła adresatów co „Nowe zadanie” w sledz), nie starsze niż doba, jeszcze niepotwierdzone przez nią „Rozumiem”.
     Każde auto/zadanie osobno, od najstarszego. */
  const OKNO_ZALADUNKU_MS = 24 * 3600000;
  function zaladunkiDoOkna(lista, o, ctx, potwierdzone) {
    if (!o || !o.dzial || !ctx || !ctx.ja) return [];
    const kiedy = z => Date.parse(z.utworzono || (z.dane || {}).czas_zlecenia || '');
    return (lista || []).filter(z => {
      const d = (z && z.dane) || {};
      if (!z || z.status !== 'nowe' || z.aktywny === false || z._oczekuje || !zaladunekZadania(d)) return false;
      if (d.dzial !== o.dzial || !naLinii(d, o) || !widoczneDla(d, ctx) || (d.wykonawca && d.wykonawca !== ctx.ja)) return false;
      if (potwierdzone && potwierdzone.has(z.id)) return false;
      const t = kiedy(z);
      return isNaN(t) || ctx.teraz - t < OKNO_ZALADUNKU_MS;
    }).sort((a, b) => (kiedy(a) || 0) - (kiedy(b) || 0));
  }

  /* Wydanie 4 (właściciel 17.12, tekst zaakceptowany): GODZINĘ przed końcem zwykłej zmiany Magazynu — otwarte (nowe, przyjęte) „Załaduj auto”
     dostają drugie okno „Zdążysz jeszcze załadować …?”, osobno dla każdego auta, raz na zmianę i auto (klucz potwierdzenia „koniec|<zmiana>|<id>”).
     Zadanie zlecone już w tej ostatniej godzinie — bez (osoba ma właśnie „Auto czeka na załadunek”). Zrobione — bez okna. Bliźniak push:
     hala.py → przypomnij_zaladunek_przed_koncem. zm — bieżąca zmiana Magazynu (zmianaMagazynu). */
  const PRZED_KONCEM_MS = 60 * 60000;
  const kluczPrzedKoncem = (zm, z) => `koniec|${zm.id}|${z.id}`;
  function zmianaMagazynu(H, chwila, slowniki) {
    if (!H || !H.zmianaDla) return null;
    // Własne zmiany Magazynu (D104) — tylko one; przerwa między nimi (np. 6:00–7:00) = brak zmiany, nie zmiana zakładu. Bliźniak: hala.py → zmiana_magazynu.
    if (H.zmianyDzialu && H.zmianyDzialu(slowniki || {}, 'magazyn')) return H.zmianaDzialu(chwila, slowniki || {}, 'magazyn');
    return H.zmianaDla(chwila, (slowniki || {}).zmiany, (slowniki || {}).plan_zmian);
  }
  function zaladunkiPrzedKoncem(lista, o, ctx, potwierdzone, zm) {
    if (!o || o.dzial !== 'magazyn' || !ctx || !ctx.ja || !zm || zm.planowana === false) return [];
    const koniec = Date.parse(zm.do), od = koniec - PRZED_KONCEM_MS;
    if (isNaN(koniec) || !(ctx.teraz >= od && ctx.teraz < koniec)) return [];
    const kiedy = z => Date.parse((z.dane || {}).czas_zlecenia || z.utworzono || '');
    return (lista || []).filter(z => {
      const d = (z && z.dane) || {};
      if (!z || !['nowe', 'przyjete'].includes(z.status) || z.aktywny === false || z._oczekuje || !zaladunekZadania(d)) return false;
      if (d.dzial !== o.dzial || !naLinii(d, o) || !widoczneDla(d, ctx) || (d.wykonawca && d.wykonawca !== ctx.ja)) return false;
      if (potwierdzone && potwierdzone.has(kluczPrzedKoncem(zm, z))) return false;
      const t = kiedy(z);
      return isNaN(t) || t < od;
    }).sort((a, b) => (kiedy(a) || 0) - (kiedy(b) || 0));
  }
  function oknoPrzedKoncem(z) {
    const s = zaladunekZadania((z && z.dane) || {});
    if (!s) return null;
    const auto = (s.auto || 'Auto') + (s.rejestracja ? ` (${s.rejestracja})` : '');
    return { tytul: `Zdążysz jeszcze załadować ${auto}?`, spedycja: s,
             zdanie: 'Do końca zmiany została godzina. Jeśli załadujesz auto teraz, koledzy z następnej zmiany zaczną od własnej pracy. Dziękujemy!' };
  }

  /* Wydanie 4 (właściciel 17.12, tekst zaakceptowany): NA POCZĄTKU zmiany Magazynu (pierwsze 30 min) — „Załaduj auto” zlecone PRZED tą zmianą
     (poprzednie zmiany go nie zrobiły), nadal otwarte, z terminem na tej zmianie: okno osobno dla każdego auta, raz na zmianę i auto (klucz
     „start|<zmiana>|<id>”). Bliźniak push: hala.py → przypomnij_zaladunek_na_start (te same reguły i teksty). */
  const START_MS = 30 * 60000;
  const kluczStartu = (zm, z) => `start|${zm.id}|${z.id}`;
  function zaladunkiNaStart(lista, o, ctx, potwierdzone, zm) {
    if (!o || o.dzial !== 'magazyn' || !ctx || !ctx.ja || !zm || zm.planowana === false) return [];
    const od = Date.parse(zm.od), koniec = Date.parse(zm.do);
    if (isNaN(od) || isNaN(koniec) || !(ctx.teraz >= od && ctx.teraz < od + START_MS)) return [];
    const kiedy = z => Date.parse((z.dane || {}).czas_zlecenia || z.utworzono || '');
    return (lista || []).filter(z => {
      const d = (z && z.dane) || {};
      if (!z || !['nowe', 'przyjete'].includes(z.status) || z.aktywny === false || z._oczekuje || !zaladunekZadania(d)) return false;
      if (d.dzial !== o.dzial || !naLinii(d, o) || !widoczneDla(d, ctx) || (d.wykonawca && d.wykonawca !== ctx.ja)) return false;
      if (potwierdzone && potwierdzone.has(kluczStartu(zm, z))) return false;
      const t = kiedy(z), termin = Date.parse(d.termin);
      return !isNaN(t) && t < od && !isNaN(termin) && termin > ctx.teraz && termin <= koniec;
    }).sort((a, b) => Date.parse(a.dane.termin) - Date.parse(b.dane.termin));
  }
  function czasDoTerminu(minuty) {
    const g = Math.floor(Math.max(0, minuty) / 60), m = Math.max(0, minuty) % 60;
    return [g ? `${g} h` : '', m || !g ? `${m} min` : ''].filter(Boolean).join(' ');
  }
  function oknoNaStart(z, teraz, H) {
    const s = zaladunekZadania((z && z.dane) || {});
    const ms = Date.parse(((z && z.dane) || {}).termin);
    if (!s || isNaN(ms)) return null;
    const auto = (s.auto || 'Auto') + (s.rejestracja ? ` (${s.rejestracja})` : '');
    const minuty = Math.floor((ms - teraz) / 60000), l = H && H.lokalny ? H.lokalny(ms) : null;
    const dwa = x => String(x).padStart(2, '0');
    return { tytul: minuty >= 45 && minuty <= 75 ? `Została tylko godzina na załadunek ${auto}` : `Do terminu załadunku ${auto} zostało ${czasDoTerminu(minuty)}`,
             spedycja: s,
             zdanie: `Nikt z poprzednich zmian nie załadował tego auta. Termin: dziś do ${l ? `${dwa(l.godz)}:${dwa(l.min)}` : '?'} — załaduj je w pierwszej kolejności.` };
  }

  // „Rozumiem” pamiętamy na tym urządzeniu dla osoby (localStorage hala.zaladunek.<osoba> = lista id, najwyżej 200 ostatnich).
  // Klucz pamięci okien załadunku: 'hala.zaladunek.<osoba>' (wpisany wprost — t_dostep sprawdza przedrostek „hala.”).
  const potwierdzoneZaladunki = ja => {
    try { const x = JSON.parse(global.localStorage.getItem('hala.zaladunek.' + ja) || '[]'); return new Set(Array.isArray(x) ? x : []); } catch (e) { return new Set(); }
  };
  const pamiecZaladunkow = new Map();                // osoba → Set (gdy localStorage nie działa — choć do końca strony)
  function potwierdzZaladunek(ja, id) {
    const s = new Set([...(pamiecZaladunkow.get(ja) || []), ...potwierdzoneZaladunki(ja), id]);
    pamiecZaladunkow.set(ja, s);
    try { global.localStorage.setItem('hala.zaladunek.' + ja, JSON.stringify([...s].slice(-200))); } catch (e) { /* pełna albo wyłączona pamięć */ }
  }
  const potwierdzoneTeraz = ja => new Set([...(pamiecZaladunkow.get(ja) || []), ...potwierdzoneZaladunki(ja)]);

  /* Okno „Auto czeka na załadunek” (wzór okna komunikatu przy „Przyjmuję” — dialog z dużymi przyciskami, bez Esc). Zwraca Promise<'spedycja'|'rozumiem'>.
     „Otwórz Spedycję” też potwierdza (osoba zobaczyła zadanie). */
  // rodzaj: brak (nowe auto), 'koniec' (ostatnia godzina zmiany zm) albo 'start' (początek zmiany zm).
  function pokazOknoZaladunku(hala, z, opcje, zm, rodzaj) {
    const zmKonca = zm && rodzaj !== 'start' ? zm : null, zmStartu = zm && rodzaj === 'start' ? zm : null;
    const doc = global.document;
    const t = zmStartu ? oknoNaStart(z, hala.teraz ? hala.teraz() : Date.now(), global.Hala) : zmKonca ? oknoPrzedKoncem(z)
      : oknoZaladunku(z, global.Hala, hala.teraz ? hala.teraz() : Date.now());
    if (!doc || !t) return Promise.resolve(null);
    let d = doc.getElementById('hala-zaladunek-okno');
    if (!d) {
      d = doc.createElement('dialog');
      d.id = 'hala-zaladunek-okno';
      d.className = 'hala-okno hala-zaladunek-okno';
      d.setAttribute('role', 'alertdialog');
      d.setAttribute('aria-labelledby', 'hala-zaladunek-tytul');
      doc.body.appendChild(d);
    }
    if (d.open) return Promise.resolve(null);          // jedno okno naraz (pilnujZaladunku i tak czeka na odpowiedź)
    const moznaSpedycje = !!(opcje && opcje.otworzSpedycje);
    d.innerHTML = `<form method="dialog">
      <h2 id="hala-zaladunek-tytul">${ikona('ciezarowka', 28)}<span>${esc(t.tytul)}</span></h2>
      <p class="hala-zaladunek-zdanie">${esc(t.zdanie)}</p>
      ${zm ? '' : `<p class="hala-zaladunek-zdanie">Masz nowe zadanie do zrobienia: <b>${esc(t.zadanie)}</b>${esc(t.termin)}.</p>
      ${(t.szczegoly || []).length ? `<dl class="hala-zaladunek-szczegoly">${t.szczegoly.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'Trasa'
        ? `<span class="znacznik nr">${esc(v)}</span>` : esc(v)}</dd>`).join('')}</dl>` : ''}
      ${t.wz ? `<p class="hala-zaladunek-wz">${ikona('dokument', 18)}<span>${esc(t.wz)}</span></p>` : ''}
      <p class="hala-okno-opis">${esc(t.wskazowka)}</p>`}
      <div class="hala-okno-przyciski hala-zaladunek-przyciski">
        ${moznaSpedycje ? `<button type="button" class="glowny" data-spedycja>${ikona('ciezarowka', 20)}Otwórz Spedycję</button>` : ''}
        <button type="button" data-rozumiem>Rozumiem</button></div></form>`;
    return new Promise(gotowe => {
      const ja = hala.pracownik && hala.pracownik.id;
      let po = false;
      const zamknij = wynik => {
        if (po) return;
        po = true; d.onclose = null;
        if (ja) potwierdzZaladunek(ja, zmKonca ? kluczPrzedKoncem(zmKonca, z) : zmStartu ? kluczStartu(zmStartu, z) : z.id);
        if (ja && zmStartu) potwierdzZaladunek(ja, z.id);        // okno na start zastępuje „Auto czeka na załadunek” tego zadania — bez dwóch okien
        if (d.open) d.close();
        gotowe(wynik);
      };
      d.querySelector('[data-rozumiem]').addEventListener('click', () => zamknij('rozumiem'));
      const sp = d.querySelector('[data-spedycja]');
      if (sp) sp.addEventListener('click', () => { zamknij('spedycja'); opcje.otworzSpedycje(t.spedycja); });
      // X w nagłówku (okna-x.js, standard GK), Esc i gest wstecz zamykają okno jak „Rozumiem” — osoba okno widziała; inaczej obietnica
      // wisiałaby i następne auto nie dostałoby okna. Przypisanie (nie addEventListener): okno jest jedno, treść podmieniana.
      d.onclose = () => zamknij('rozumiem');
      d.showModal();
      const pierwszy = d.querySelector('button'); if (pierwszy && pierwszy.focus) pierwszy.focus();
    });
  }

  /* Okno zbiorcze (oknoZaladunkow) — ten sam dialog co pojedyncze, na cały ekran telefonu. „Rozumiem”, X, Esc i „Otwórz Spedycję”
     potwierdzają KAŻDE zadanie z listy (potwierdzZaladunek(ja, id) — format pamięci bez zmian). Zwraca Promise<'spedycja'|'rozumiem'|null>. */
  function pokazOknoZaladunkow(hala, lista, opcje) {
    const doc = global.document;
    const t = oknoZaladunkow(lista, global.Hala, hala.teraz ? hala.teraz() : Date.now());
    if (!doc || !t) return Promise.resolve(null);
    let d = doc.getElementById('hala-zaladunek-okno');
    if (!d) {
      d = doc.createElement('dialog');
      d.id = 'hala-zaladunek-okno';
      d.setAttribute('role', 'alertdialog');
      d.setAttribute('aria-labelledby', 'hala-zaladunek-tytul');
      doc.body.appendChild(d);
    }
    if (d.open) return Promise.resolve(null);
    d.className = 'hala-okno hala-zaladunek-okno hala-zaladunek-wiele';
    const moznaSpedycje = !!(opcje && opcje.otworzSpedycje);
    d.innerHTML = `<form method="dialog">
      <h2 id="hala-zaladunek-tytul">${ikona('ciezarowka', 28)}<span>${esc(t.tytul)}</span></h2>
      <p class="hala-zaladunek-zdanie">${esc(t.zdanie)}</p>
      <ul class="hala-zaladunek-lista">${t.wiersze.map(w => `<li data-id="${esc(w.id)}">
        <span class="hala-zaladunek-lista-gora"><span class="znacznik nr">${esc(w.nr)}</span><b>${esc(w.auto)}</b></span>
        ${w.kierowca ? `<span>Kierowca: ${esc(w.kierowca)}</span>` : ''}
        ${w.termin ? `<span>Załaduj ${esc(w.termin)}</span>` : ''}
        ${w.wz ? `<span class="hala-zaladunek-lista-wz">${ikona('dokument', 16)}Transport wewnętrzny — dołącz WZ</span>` : ''}</li>`).join('')}</ul>
      <p class="hala-okno-opis">${esc(t.wskazowka)}</p>
      <div class="hala-okno-przyciski hala-zaladunek-przyciski">
        ${moznaSpedycje ? `<button type="button" class="glowny" data-spedycja>${ikona('ciezarowka', 20)}Otwórz Spedycję</button>` : ''}
        <button type="button" data-rozumiem>Rozumiem</button></div></form>`;
    return new Promise(gotowe => {
      const ja = hala.pracownik && hala.pracownik.id;
      let po = false;
      const zamknij = wynik => {
        if (po) return;
        po = true; d.onclose = null;
        if (ja) t.wiersze.forEach(w => potwierdzZaladunek(ja, w.id));
        if (d.open) d.close();
        d.className = 'hala-okno hala-zaladunek-okno';
        gotowe(wynik);
      };
      d.querySelector('[data-rozumiem]').addEventListener('click', () => zamknij('rozumiem'));
      const sp = d.querySelector('[data-spedycja]');
      if (sp) sp.addEventListener('click', () => { zamknij('spedycja'); opcje.otworzSpedycje(t.spedycja); });
      d.onclose = () => zamknij('rozumiem');
      d.showModal();
      const pierwszy = d.querySelector('button'); if (pierwszy && pierwszy.focus) pierwszy.focus();
    });
  }

  /* Pilnuje okien „Auto czeka na załadunek”: przy starcie, po zmianie zadań i po powrocie do karty — jedno okno naraz, każde auto osobno.
     opcje: { zlecenia() — dział jak w sledz, otworzSpedycje({nr, data}), dzwiek() — opcjonalnie sygnał przy oknie }. */
  const pilnowaneZaladunki = new WeakSet();
  /* Czy osoba właśnie coś wypełnia: formularz zadania (Zrobione / Nie mogę / notatka), otwarta pozycja listy albo inne okno. */
  function formularzWToku(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return false;
    return !!doc.querySelector('.hala-zlecenie-formularz, .hala-pozycja[aria-expanded="true"], dialog[open]');
  }
  function pilnujZaladunku(hala, opcje) {
    if (!hala || pilnowaneZaladunki.has(hala) || !global.document || !opcje || !opcje.zlecenia) return;
    pilnowaneZaladunki.add(hala);
    let zajete = false, zegar = null;
    const przejrzyj = async () => {
      if (zajete) return;
      const doc = global.document;
      if (doc.visibilityState && doc.visibilityState !== 'visible') return;
      if (!hala.zalogowany || !hala.zalogowany() || !hala.pracownik) return;
      // Audyt końcowy 18.12: okno nie wyskakuje w trakcie robienia zadania (otwarty formularz zadania albo pozycji, inne okno) —
      // zasłaniało formularz zdjęcia. Czeka, aż osoba skończy, i patrzy znowu za chwilę.
      if (formularzWToku(doc)) { clearTimeout(zegar); zegar = setTimeout(przejrzyj, 5000); return; }
      const ctx = kontekst(hala, {});
      const wszystkie = hala.obiekty('zlecenie'), o = opcje.zlecenia(), pot = potwierdzoneTeraz(ctx.ja);
      // Kolejność: początek zmiany (auto z poprzednich zmian, termin na tej) → nowe auta → „Zdążysz jeszcze …?” w ostatniej godzinie.
      // Zadanie z oknem na start nie dostaje już „Auto czeka na załadunek” (jedno okno o jednym aucie).
      const zm = zmianaMagazynu(global.Hala, ctx.teraz, hala.slowniki);
      const start = zm ? zaladunkiNaStart(wszystkie, o, ctx, pot, zm) : [];
      const zeStartu = new Set(start.map(z => z.id));
      const lista = zaladunkiDoOkna(wszystkie, o, ctx, pot).filter(z => !zeStartu.has(z.id));
      const koniec = zm && !start.length && !lista.length ? zaladunkiPrzedKoncem(wszystkie, o, ctx, pot, zm) : [];
      if (!start.length && !lista.length && !koniec.length) return;
      zajete = true;
      try {
        if (opcje.dzwiek) { try { opcje.dzwiek(); } catch (e) { /* dźwięk nie może zablokować okna */ } }
        if (start.length) await pokazOknoZaladunku(hala, start[0], opcje, zm, 'start');
        else if (lista.length > 1) await pokazOknoZaladunkow(hala, lista, opcje);      // #8: kilka aut naraz — jedno okno z listą
        else await pokazOknoZaladunku(hala, lista[0] || koniec[0], opcje, lista.length ? null : zm, 'koniec');
      } finally { zajete = false; }
      setTimeout(przejrzyj, 400);                                                // następne auto, jeśli czeka
    };
    const pozniej = () => { clearTimeout(zegar); zegar = setTimeout(przejrzyj, 800); };
    hala.na('sesja', pozniej);
    hala.na('zmiana', ({ typ }) => { if (typ === 'zlecenie' || typ === '*') pozniej(); });
    if (global.document.addEventListener) global.document.addEventListener('visibilitychange', pozniej);
    setInterval(przejrzyj, 60000);                     // ostatnia godzina zmiany zaczyna się bez żadnego zdarzenia — co minutę patrzymy na zegar
    pozniej();
  }

  const HalaZlecenia = { naTeZmiane, przykladNieMoge, zaladunekZadania, oknoZaladunku, oknoZaladunkow, pokazOknoZaladunkow, terminZaladunku, naglowekListy, zaladunkiDoOkna, zaladunkiPrzedKoncem, oknoPrzedKoncem, zaladunkiNaStart, oknoNaStart, czasDoTerminu, zmianaMagazynu, potwierdzZaladunek, pokazOknoZaladunku, pilnujZaladunku, numerZaleglego, ileKart, pilnujInfo, etykietaStatusu, maszynyZlecenia, juzZrobione, wymaganiaZ, zaliczSkan, dopiszPostep, wiersze, wierszeDla, przepadlo, poCzasieDoZrobienia, widoczneDla, krokiStatusu, otworzFormularz, mojeZgloszenia,
                         brakuje, tekstBraku, wymogiZaliczone, skanMaszyny, doZrobienia, zalegle, rysujZalegle, rysuj, sledz, formularz, opisPowiadomienia,
                         pozycjeWiersza, odhaczPozycje, zakonczJesliGotowe, otworzPozycje, doZamkniecia, zapytajOZamknieciu, pilnujZamkniecia, odlozZamkniecie: odloz, odlozoneZamkniecie: odlozoneTeraz, daneRozdzialu, rozdzialWiersza, mozeOdlozycNarzedzia, akcjeKarty, LIMIT_ZDJECIA,
                         TEKST_POPRZEDNIEJ, poprzedniaNiepelna, ostrzezPoprzednia, potwierdzKonto,
                         rodzajDoPotwierdzenia, formularzWToku };
  global.HalaZlecenia = HalaZlecenia;
  if (typeof module !== 'undefined' && module.exports) module.exports = HalaZlecenia;
})(typeof window !== 'undefined' ? window : globalThis);
