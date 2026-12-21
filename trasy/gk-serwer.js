/* GK Serwer — karta „Aktualizacja serwera” (do 21.12 „Serwer GK”; właściciel 17.12, wydanie 5): pierwsza w Ustawieniach Panelu Zarządczego GK i GK Strefa Płyt, tylko
   dla Menedżera. Jedno źródło: hub wspolne/klient/gk-serwer.js, GK Trasy ma kopię 1:1 w web/ (pilnuje .github/spojnosc.py) — ten sam
   wygląd i te same teksty w obu aplikacjach. Stan liczy hub (opis_serwera_gk w hala.py): Panel pyta GET /api/v1/admin/serwer, Strefa
   Płyt — swoje /api/serwer-gk, które pyta hub kluczem programu. Uprawnienia sprawdza serwer; ten plik tylko rysuje to, co dostanie.

   Użycie: GKSerwer.karta(el, { pobierz: async () => stan, aktualizuj: async () => stan, potwierdz: async (tytul, tresc, tak) => bool,
   komunikat: (tekst, rodzaj) => …, komunikatBledu: e => tekst, klasy: { karta, naglowek, plakietka: kolor => klasa, tekst, alarm,
   przycisk } }) → { odswiez(), zatrzymaj() }. Czyste funkcje (GKSerwer.opis, dataWersji) testuje wspolne/testy/serwer-testy.js. */
(function (g) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));
  const ODSWIEZ_MS = 15000, ODSWIEZ_W_TRAKCIE_MS = 5000;
  const dwa = n => String(n).padStart(2, '0');

  /* „2026-12-17T06:12” (wersja wydania = czas budowy, czas biura) albo ISO z UTC → „17.12.2026 06:12” / „dziś 06:12”. */
  function kiedy(iso, teraz) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(iso));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(iso);
    if (isNaN(d.getTime())) return '';
    const t = new Date(teraz == null ? Date.now() : teraz);
    const godz = `${dwa(d.getHours())}:${dwa(d.getMinutes())}`;
    if (d.toDateString() === t.toDateString()) return `dziś ${godz}`;
    const wczoraj = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1);
    if (d.toDateString() === wczoraj.toDateString()) return `wczoraj ${godz}`;
    return `${dwa(d.getDate())}.${dwa(d.getMonth() + 1)}.${d.getFullYear()} ${godz}`;
  }
  function dataWersji(w, teraz) {
    if (!w) return '';
    const k = kiedy(w.data, teraz);
    return k ? `${w.wersja} (${k})` : String(w.wersja || '');
  }

  /* Etap aktualizacji (aktualizator pisze go do aktualizacja.json — Serwer/aktualizacja.py „etap”): co serwer robi teraz. */
  const ETAPY = {
    pobieranie: 'Pobiera nową wersję z GitHuba — programy działają normalnie.',
    przygotowana: 'Nowa wersja gotowa do instalacji — przerwa ok. 1–2 min.',
    kopia: 'Robi kopię programów i baz — programy działają normalnie.',
    instalacja: 'Instaluje nową wersję — programy GK są teraz wyłączone (przerwa kilka minut).',
    uruchamianie: 'Uruchamia programy od nowa i sprawdza, czy odpowiadają.',
  };
  const WYNIKI_OSTATNIEJ = { zainstalowana: 'udana', cofnieta: 'nie wstała — serwer wrócił do poprzedniej wersji', blad: 'błąd' };
  const ZAPISY_W_PRZERWIE = 'Zapisy z telefonów i komputerów w czasie przerwy czekają w urządzeniu i wyślą się same (nowe trasy, klienci i import — po przerwie).';

  /* Odpowiedź huba → co pokazać: plakietka, wiersze tekstu, stan prośby, przycisk. */
  function opis(d, teraz) {
    if (!d || !d.na_serwerze) {
      return { brak: true, plakietka: { tekst: 'Niedostępne', kolor: 'neutral' },
        wiersze: [{ tekst: (d && d.powod) || 'To nie jest serwer GK z automatem aktualizacji.' }], przycisk: { widoczny: false } };
    }
    const z = d.zainstalowana, n = d.najnowsza, etap = d.etap && ETAPY[d.etap.kod] ? d.etap : null;
    const wiersze = [{ etykieta: 'Zainstalowana', tekst: z ? dataWersji(z, teraz) : 'bez numeru wydania' }];
    if (d.nowsza) wiersze.push({ etykieta: 'Nowsza', tekst: dataWersji(n, teraz), wazne: true });
    else if (n && n.numer) wiersze.push({ etykieta: 'Najnowsza', tekst: `${dataWersji(n, teraz)} — nowszej nie ma` });
    if (n && n.blad) wiersze.push({ tekst: `Nie udało się sprawdzić GitHuba: ${String(n.blad).replace(/\.$/, '')}.`, alarm: true });
    else if (!n) wiersze.push({ tekst: 'Serwer jeszcze nie sprawdził, czy jest nowsza wersja (sprawdza co noc o 3:00).' });
    const ost = d.ostatnia_aktualizacja;
    if (ost && ost.czas) {
      wiersze.push({ etykieta: 'Ostatnia aktualizacja', alarm: ost.wynik === 'cofnieta' || ost.wynik === 'blad',
        tekst: `${kiedy(ost.czas, teraz)} — ${WYNIKI_OSTATNIEJ[ost.wynik] || ost.wynik || '?'}${ost.na ? ` (${ost.z ? `${ost.z} → ` : ''}${ost.na})` : ''}` });
    }
    let plakietka, stan = null;
    const pr = d.prosba || d.ostatnia_prosba;
    /* 21.12 (żywy serwer): „trwa” bez etapu, a ostatnia aktualizacja skończyła się PO prośbie i nowszej wersji nie ma — prośba jest
       zakończona (stary hub nie czytał czasu aktualizatora bez strefy i trzymał „trwa” do 30 min). Hub już to liczy sam; tu zabezpieczenie. */
    const czasMs = t => { const x = t ? new Date(t).getTime() : NaN; return isNaN(x) ? 0 : x; };
    const zakonczona = d.stan === 'trwa' && !etap && !d.nowsza && !!(ost && ost.czas && pr && pr.czas)
      && czasMs(ost.czas) >= czasMs(pr.czas) && czasMs(pr.czas) > 0;
    if (zakonczona) d = Object.assign({}, d, { stan: '', mozna: true, powod: '' });
    const ktoKiedy = pr ? `${kiedy(pr.czas, teraz)}${pr.kto ? `, ${pr.kto}` : ''}${pr.skad === 'trasy' ? ' (GK Strefa Płyt)' : pr.skad === 'panel' ? ' (GK Produkcja)' : ''}` : '';
    if (d.stan === 'czeka') {
      plakietka = { tekst: 'Czeka na serwer', kolor: 'uwaga' };
      stan = { tekst: `Prośba wysłana ${ktoKiedy} — serwer zacznie w ciągu minuty.`, kolor: 'uwaga' };
    } else if (d.stan === 'trwa' || etap) {
      plakietka = { tekst: 'Trwa aktualizacja', kolor: 'uwaga' };
      stan = { tekst: etap ? `${ETAPY[etap.kod]}${etap.czas ? ` Od ${kiedy(etap.czas, teraz)}.` : ''}`
        : `Serwer podjął prośbę (${ktoKiedy}) — sprawdza i instaluje nową wersję.`, kolor: 'uwaga' };
    } else if (d.stan === 'nie_podjeta') {
      plakietka = { tekst: 'Prośba nie podjęta', kolor: 'alarm' };
      stan = { tekst: `Prośba z ${ktoKiedy} czeka dłużej niż 20 minut — serwer jej nie podjął. Spróbuj jeszcze raz; gdy to się powtarza, daj znać integratorowi.`, kolor: 'alarm' };
    } else if (d.wynik === 'blad') {
      plakietka = { tekst: 'Błąd', kolor: 'alarm' };
      stan = { tekst: d.opis || 'Serwer nie może sprawdzić nowych wersji.', kolor: 'alarm' };
    } else if (d.nowsza) plakietka = { tekst: 'Jest nowsza wersja', kolor: 'uwaga' };
    else if (ost && ost.wynik === 'cofnieta' && d.wynik !== 'zainstalowana') plakietka = { tekst: 'Wróciła stara wersja', kolor: 'alarm' };
    else plakietka = { tekst: 'Aktualny', kolor: 'ok' };
    const gotowa = d.przygotowana && d.nowsza && d.przygotowana.numer === (n || {}).numer;
    if (gotowa && !stan) stan = { tekst: ETAPY.przygotowana, kolor: 'ok' };
    return { brak: false, plakietka, wiersze, stan, zapisy: ZAPISY_W_PRZERWIE,
      przycisk: { widoczny: true, mozna: !!d.mozna, napis: 'Zaktualizuj teraz', powod: d.mozna ? '' : (d.powod || '') },
      wTrakcie: d.stan === 'czeka' || d.stan === 'trwa' || !!etap };
  }

  const POTWIERDZ_TYTUL = 'Zaktualizować serwer teraz?';
  const POTWIERDZ_TRESC = 'Serwer pobierze najnowsze wydanie z GitHuba i zainstaluje je w ciągu kilku minut. Programy w biurze (GK Produkcja, '
    + 'GK Strefa Płyt, GK Flota i GK Szkolenia) wyłączą się na chwilę — najlepiej poza godzinami pracy. ' + ZAPISY_W_PRZERWIE;

  function html(m, k, wysyla) {
    const pl = `<span class="${esc(k.plakietka(m.plakietka.kolor))}">${esc(m.plakietka.tekst)}</span>`;
    const wiersz = w => `<p class="${esc(w.alarm ? k.alarm : k.tekst)}">${w.etykieta ? `${esc(w.etykieta)}: ` : ''}${w.wazne ? `<b>${esc(w.tekst)}</b>` : esc(w.tekst)}</p>`;
    const przycisk = m.przycisk.widoczny ? `<div class="przyciski gk-serwer-przyciski"><button type="button" class="${esc(k.przycisk)}" data-gk-serwer="aktualizuj"${
      m.przycisk.mozna && !wysyla ? '' : ' disabled'}>${wysyla ? 'Wysyłam…' : esc(m.przycisk.napis)}</button></div>` : '';
    return `<section class="${esc(k.karta)} gk-serwer" aria-live="polite">
      <${k.naglowek || 'h3'} class="gk-serwer-naglowek"><span>Aktualizacja serwera ${pl}</span></${k.naglowek || 'h3'}>
      ${m.wiersze.map(wiersz).join('')}
      ${m.stan ? `<p class="${esc(m.stan.kolor === 'alarm' ? k.alarm : k.tekst)}"><b>${esc(m.stan.tekst)}</b></p>` : ''}
      ${przycisk}
      ${m.brak ? '' : `<p class="${esc(k.tekst)}">Serwer sam sprawdza i instaluje nowe wersje co noc o 3:00. Przycisk robi to od razu. ${esc(m.zapisy)}</p>`}
    </section>`;
  }

  function karta(el, o) {
    let stan = null, blad = '', wysyla = false, zegar = null, zyje = true;
    const k = o.klasy;
    function rysuj() {
      if (!zyje || !el.isConnected) { zatrzymaj(); return; }
      if (!stan) { el.innerHTML = `<section class="${esc(k.karta)} gk-serwer"><${k.naglowek || 'h3'}>Aktualizacja serwera</${k.naglowek || 'h3'}><p class="${esc(blad ? k.alarm : k.tekst)}">${esc(blad || 'Wczytuję…')}</p></section>`; return; }
      const m = opis(stan, Date.now());
      const nowy = html(m, k, wysyla);
      if (el.dataset.gkSerwer !== nowy) { el.innerHTML = nowy; el.dataset.gkSerwer = nowy; }
      const b = el.querySelector('[data-gk-serwer="aktualizuj"]');
      if (b) b.onclick = aktualizuj;
      clearTimeout(zegar);
      zegar = setTimeout(odswiez, m.wTrakcie ? ODSWIEZ_W_TRAKCIE_MS : ODSWIEZ_MS);
    }
    async function odswiez() {
      clearTimeout(zegar);
      if (!zyje || !el.isConnected) { zatrzymaj(); return; }
      try { stan = await o.pobierz(); blad = ''; } catch (e) {
        // W czasie przerwy programy nie odpowiadają — zostaje ostatni stan, próbujemy dalej.
        blad = o.komunikatBledu(e);
        if (stan && opis(stan, Date.now()).wTrakcie) blad = '';
      }
      if (stan && blad) { delete el.dataset.gkSerwer; stan = null; }
      rysuj();
      if (!stan) { clearTimeout(zegar); zegar = setTimeout(odswiez, ODSWIEZ_MS); }
    }
    async function aktualizuj() {
      if (wysyla || !(await o.potwierdz(POTWIERDZ_TYTUL, POTWIERDZ_TRESC, 'Zaktualizuj'))) return;
      wysyla = true; rysuj();
      try {
        stan = await o.aktualizuj();
        o.komunikat('Prośba wysłana — serwer zacznie w ciągu minuty.', 'ok');
      } catch (e) {
        o.komunikat(o.komunikatBledu(e), 'blad');
        try { stan = await o.pobierz(); } catch (e2) { /* stan zostaje */ }
      } finally { wysyla = false; rysuj(); }
    }
    function zatrzymaj() { zyje = false; clearTimeout(zegar); }
    rysuj();
    odswiez();
    return { odswiez, zatrzymaj };
  }

  g.GKSerwer = { opis, karta, html, dataWersji, kiedy, ETAPY, ZAPISY_W_PRZERWIE, POTWIERDZ_TRESC };
})(typeof window !== 'undefined' ? window : globalThis);
