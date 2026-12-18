/* Panel Zarządczy GK — okno „Eksport” (właściciel 2026-12-14: „w taki jasny sposób ze spójnymi danymi”).

   Miejsce: Statystyki → zakładka „Eksport” (dawniej „Pliki”, kod zakładki `pliki` bez zmian) — tam, gdzie od 10.12 są pliki ze statystyk,
   i dla tych samych ról: Prezes, Menedżer, Kierownik zakładu (HalaEksport.mozePobierac; hub odmawia reszcie 403 — hala_eksport.py).
   Układ jak Wyniki obok: chipy wyboru u góry (Zadania · RCP · KJ i UR), pod nimi filtry (Od, Do, Osoba, Dział, Status).
   14.12 wieczór (właściciel: spójnie z Panelem SP — Logistyka/GK Trasy/_zrodlo/web/wskazniki.js rysujPlikiStatystyk): karta
   „Zadania z okresu 14.12.2026–20.12.2026” z linią liczb („12 zadań · 30 zdjęć · osoba: wszystkie · dział: wszystkie” — hub
   GET /api/v1/eksport/panel/<obszar>.podsumowanie, te same liczby co plik), pod nią wiersze Zdjęcia (ZIP) · Raport PDF · Excel (.xlsx):
   tytuł, jedno zdanie, po prawej obrysowany „Pobierz” z ikoną (telefon — przycisk pod opisem na całą szerokość). Niżej „Zestawienia”
   w tym samym układzie: każde zestawienie (HalaEksport.dlaRol) w wierszu z menu „Pobierz ▾” (Excel, PDF, Word, CSV — GKPliki, jak SP);
   okres z filtrów u góry. RCP nie ma zdjęć — wiersza ZIP przy RCP nie ma.

   Plik robi hub: GET /api/v1/eksport/panel/<obszar>.<format>?od&do&osoba&dzial&status; pobiera hala.pobierz (token w nagłówku, nie
   w adresie; działa też z GitHub Pages — adres huba z konfiguracja.json). Nazwa pliku z nagłówka huba, np. „Panel GK - RCP
   01.12.2026-14.12.2026.xlsx”. Gdy na serwerze nie ma Microsoft Edge, zamiast PDF przychodzi raport HTML do druku — mówimy to wprost.
   Czyste funkcje (okresDomyslny, adres, opis, formaty, nazwaPliku) testuje panel/testy/widok-testy.js. */
(function (global) {
  'use strict';

  const WSZYSTKIE = '— wszystkie —';
  const OBSZARY = {
    // „— wszystkie —” jak puste pozycje list w Panelu SP („— wszyscy —” / „— wszystkie —”); liczba i rodzaj do linii podsumowania.
    zadania: { nazwa: 'Zadania', formaty: ['zip', 'pdf', 'xlsx'], dzialy: true, pozycje: ['zadanie', 'zadania', 'zadań'],
               statusy: [['', WSZYSTKIE], ['w_toku', 'W toku'], ['do_odbioru', 'Do odbioru'], ['odebrane', 'Odebrane']] },
    // 14.12 (właściciel, jak iMAG): RCP ma filtr „Spółka” i dwa pliki dla płac (WAPRO) — jedna spółka na plik.
    rcp: { nazwa: 'RCP', formaty: ['pdf', 'xlsx'], place: ['wapro-csv', 'wapro-txt'], dzialy: false, spolki: true, statusy: [['', '— wszystkie dni —'], ['zatwierdzone', 'Tylko zatwierdzone']] },
    kjur: { nazwa: 'KJ i UR', formaty: ['zip', 'pdf', 'xlsx'], dzialy: true, pozycje: ['zgłoszenie', 'zgłoszenia', 'zgłoszeń'],
            statusy: [['', WSZYSTKIE], ['otwarte', 'Otwarte'], ['zamkniete', 'Zamknięte']] },
  };
  const FORMATY = {
    zip: { nazwa: 'Zdjęcia (ZIP)', ikona: 'galeria' },
    pdf: { nazwa: 'Raport PDF', ikona: 'dokument' },
    xlsx: { nazwa: 'Excel (.xlsx)', ikona: 'arkusz' },       // B7 (15.12): arkusz z gk-ikony.js (dawniej „lista” = kwadrat z haczykiem); tak samo Panel SP
    'wapro-csv': { nazwa: 'Dla płac (WAPRO) — CSV', ikona: 'dokument' },
    'wapro-txt': { nazwa: 'Dla płac (WAPRO) — TXT', ikona: 'dokument' },
  };
  const DZIALY_KJUR = [['ur', 'Utrzymanie Ruchu'], ['kj', 'Kontrola Jakości']];
  /* Jedno zdanie pod każdym kaflem: co dokładnie jest w pliku (okres dopisuje opis()). Kolumny — hala_eksport.py. */
  const OPISY = {
    zadania: {
      zip: 'Folder na każde zadanie (numer, data, osoba) ze zdjęciami wykonania, kroków i odbioru oraz spis.csv',
      pdf: 'Strona tytułowa z okresem i filtrami, tabela zadań jak w Wynikach i miniatury zdjęć przy każdym zadaniu',
      xlsx: 'Arkusz „Zadania” (te same kolumny i liczby co zestawienie CSV i Wyniki) oraz arkusz „Zdjęcia” z nazwami plików z ZIP',
    },
    rcp: {
      pdf: 'Zestawienie godzin na osobę i lista dni: wejście, wyjście, przerwy, godziny, spóźnienie, uwagi i zatwierdzenie',
      xlsx: 'Arkusz „Zestawienie” (te same godziny co RCP → Zestawienie) i arkusz „Dni” — godziny jako liczby, daty jako daty',
      'wapro-csv': 'Plik do WAPRO wybranej spółki: wiersz na osobę i dzień — numer WAPRO, data, nadgodziny 50 %, 100 % i godziny normalne (tylko zatwierdzone dni)',
      'wapro-txt': 'Plik do WAPRO wybranej spółki: wejścia i wyjścia każdej osoby (numer WAPRO, data, godzina) po korektach, tylko zatwierdzone dni',
    },
    kjur: {
      zip: 'Folder na każde zgłoszenie (awarie UR, zgłoszenia, reklamacje, alerty i partie KJ) ze zdjęciami oraz spis.csv',
      pdf: 'Strona tytułowa z okresem i filtrami, tabela zgłoszeń KJ i UR (kto, kiedy, status, rozwiązanie) i miniatury zdjęć',
      xlsx: 'Arkusz „KJ i UR”: numer, rodzaj, dział, kiedy, linia, maszyna, kto zgłosił, status, przestój, rozwiązanie; arkusz „Zdjęcia”',
    },
  };

  const dwa = n => String(n).padStart(2, '0');
  const dataPl = s => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : String(s || ''));
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Okres domyślny (dni zakładu): RCP — od 1. dnia miesiąca do dziś (jak RCP → Zestawienie), Zadania i KJ/UR — bieżący tydzień pon.–niedz. */
  function okresDomyslny(obszar, teraz) {
    const l = global.Hala.lokalny(teraz);
    if (obszar === 'rcp') return { od: `${l.rok}-${dwa(l.miesiac)}-01`, do: `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}` };
    const d = new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien));
    const pon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000);
    const nd = new Date(pon.getTime() + 6 * 86400000);
    const iso = x => `${x.getUTCFullYear()}-${dwa(x.getUTCMonth() + 1)}-${dwa(x.getUTCDate())}`;
    return { od: iso(pon), do: iso(nd) };
  }

  const formaty = obszar => ((OBSZARY[obszar] || {}).formaty || []).slice();

  /* Adres pliku albo błąd po polsku (te same reguły co hub: daty, „od” ≤ „do”, najwyżej rok). */
  function adres(s) {
    const w = s || {};
    if (!OBSZARY[w.obszar] || !formaty(w.obszar).includes(w.format)) return { blad: 'Wybierz, co pobrać.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.od || '') || !/^\d{4}-\d{2}-\d{2}$/.test(w.do || '')) return { blad: 'Podaj daty od i do.' };
    if (w.od > w.do) return { blad: 'Data „od” jest po dacie „do”.' };
    if ((Date.parse(w.do) - Date.parse(w.od)) / 86400000 > 366) return { blad: 'Najwyżej rok naraz — podziel okres na krótsze.' };
    const q = [['od', w.od], ['do', w.do], ['osoba', w.osoba], ['dzial', OBSZARY[w.obszar].dzialy ? w.dzial : ''], ['status', w.status],
               ['spolka', OBSZARY[w.obszar].spolki ? w.spolka : '']]
      .filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return { sciezka: `/api/v1/eksport/panel/${w.obszar}.${w.format}?${q}` };
  }

  /* Nazwa pliku jak w hubie (hala_eksport.nazwa_pliku) — do opisu i testów; samo pobranie bierze nazwę z nagłówka huba. */
  const nazwaPliku = (obszar, od, do_, format) => `GK Produkcja - ${OBSZARY[obszar].nazwa} ${dataPl(od)}-${dataPl(do_)}.${format}`;

  function opis(obszar, format, od, do_) {
    const t = (OPISY[obszar] || {})[format];
    if (!t) return '';
    const okres = od && do_ ? ` — ${dataPl(od)}–${dataPl(do_)}.` : '.';
    return t + okres;
  }

  /* Nagłówek karty jak w Panelu SP („Trasy z okresu 14.12.2026–20.12.2026”). */
  const tytulKarty = (obszar, od, do_) => `${(OBSZARY[obszar] || { nazwa: '' }).nazwa} z okresu ${
    od === do_ ? dataPl(od) : `${dataPl(od)}–${dataPl(do_)}`}`;

  const odmiana = (n, jeden, kilka, wiele) => {
    if (n === 1) return jeden;
    const d = n % 10, s = n % 100;
    return d >= 2 && d <= 4 && (s < 12 || s > 14) ? kilka : wiele;
  };
  /* Linia pod nagłówkiem z odpowiedzi huba (…/<obszar>.podsumowanie) — jak SP „3 trasy · 8 dostaw · 6 zdjęć · kierowca: wszyscy”. */
  function tekstPodsumowania(obszar, w) {
    if (!w) return '';
    const filtry = [`osoba: ${w.osoba}`].concat(w.dzial ? [`dział: ${w.dzial}`] : []).concat(w.status ? [`status: ${w.status}`] : []);
    if (obszar === 'rcp') {
      return [`${w.osoby} ${odmiana(w.osoby, 'osoba', 'osoby', 'osób')}`, `${w.dni} ${w.dni === 1 ? 'dzień' : 'dni'}`, `czas pracy: ${w.czas}`]
        .concat(filtry).join(' · ');
    }
    const p = (OBSZARY[obszar] || {}).pozycje || ['pozycja', 'pozycje', 'pozycji'];
    return [`${w.pozycje} ${odmiana(w.pozycje, ...p)}`, `${w.zdjecia} ${odmiana(w.zdjecia, 'zdjęcie', 'zdjęcia', 'zdjęć')}`].concat(filtry).join(' · ');
  }
  const adresPodsumowania = s => {
    const a = adres(Object.assign({}, s, { format: formaty(s.obszar)[0] }));
    return a.blad ? a : { sciezka: a.sciezka.replace(/\.(zip|pdf|xlsx)\?/, '.podsumowanie?') };
  };

  /* Plik dla płac WAPRO (iMAG): jedna spółka na plik — bez spółki odmowa jak w iMAG. Serwer: GET /api/v1/panel/rcp/eksport-place (JSON z treścią);
     zapis bez BOM (UTF-8, CRLF — tak, jak przyszło z serwera). */
  const ODMOWA_BEZ_SPOLKI = 'Do wygenerowania pliku konieczne jest wybranie spółki (firmy WAPRO) w filtrach.';
  function adresPlace(s) {
    const w = s || {};
    if (!w.spolka) return { blad: ODMOWA_BEZ_SPOLKI };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.od || '') || !/^\d{4}-\d{2}-\d{2}$/.test(w.do || '')) return { blad: 'Podaj daty od i do.' };
    if (w.od > w.do) return { blad: 'Data „od” jest po dacie „do”.' };
    const format = String(w.format || '').replace('wapro-', '');
    return { sciezka: `/api/v1/panel/rcp/eksport-place?od=${w.od}&do=${w.do}&format=${format}&spolka=${encodeURIComponent(w.spolka)}`, format };
  }
  async function pobierzPlace(hala, s) {
    const a = adresPlace(s);
    if (a.blad) throw new Error(a.blad);
    const w = await hala.zapytaj('GET', a.sciezka);
    if (!w.wiersze) throw new Error(w.bez_numeru && w.bez_numeru.length ? `Nikt z dniami w tym okresie nie ma numeru WAPRO: ${w.bez_numeru.join(', ')}.` : 'Brak zatwierdzonych dni tej spółki w tym okresie.');
    const blob = new Blob([w.tresc], { type: a.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = w.nazwa_pliku;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    return w;
  }

  const stan = { obszar: 'zadania', wpisane: false, od: '', do: '', osoba: '', dzial: '', status: '', spolka: '' };
  let spolki = null;                                   // słownik spółek z RCP (raz na sesję okna)
  let trwa = false;

  function osobyDoWyboru(hala) {
    return (hala.pracownicy || []).filter(p => p && p.aktywny !== false && !(p.role || []).every(r => r === 'ekran'))
      .map(p => [p.id, p.nazwa || p.id]).sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'pl'));
  }
  function dzialyDoWyboru(hala, obszar) {
    if (obszar === 'kjur') return DZIALY_KJUR;
    return ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.dzialy) || []).map(d => [d.kod, d.nazwa]);
  }
  const opcje = (lista, wybrana) => lista.map(([v, n]) => `<option value="${esc(v)}"${v === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
  // 16 px w przycisku „Pobierz” — jak ikonka() w Panelu SP.
  const ikona = (n, r) => (global.GKIkony ? `<span class="ik" aria-hidden="true">${global.GKIkony.html(n, r || 16)}</span>` : '');

  function rysuj(el, hala, o) {
    if (!el) return;
    const role = (hala.pracownik && hala.pracownik.role) || [];
    const op = o || {};
    const zestEl = op.zestawienia || null;
    if (!global.HalaEksport || !global.HalaEksport.mozePobierac(role)) { el.innerHTML = ''; if (zestEl) zestEl.innerHTML = ''; return; }
    if (!stan.wpisane || !stan.od) Object.assign(stan, okresDomyslny(stan.obszar, hala.teraz()));
    const ob = OBSZARY[stan.obszar];
    const dzialy = dzialyDoWyboru(hala, stan.obszar);
    if (!ob.dzialy || !dzialy.some(([k]) => k === stan.dzial)) stan.dzial = '';
    if (!ob.statusy.some(([k]) => k === stan.status)) stan.status = '';
    const bezSieci = hala.polaczenie && hala.polaczenie.online === false;
    el.innerHTML = `
      <div class="eksport-okno">
        <div class="chipy wyniki-okresy" role="group" aria-label="Co eksportować">
          ${Object.keys(OBSZARY).map(k => `<button type="button" class="chip" data-eksport-obszar="${k}" aria-pressed="${k === stan.obszar}">${esc(OBSZARY[k].nazwa)}</button>`).join('')}
        </div>
        <form class="filtry-zlecen" data-eksport-filtry autocomplete="off" novalidate aria-label="Filtry eksportu">
          <label>Od<input type="date" name="od" value="${esc(stan.od)}"></label>
          <label>Do<input type="date" name="do" value="${esc(stan.do)}"></label>
          <label>Osoba<select name="osoba">${opcje([['', WSZYSTKIE]].concat(osobyDoWyboru(hala)), stan.osoba)}</select></label>
          ${ob.dzialy ? `<label>Dział<select name="dzial">${opcje([['', WSZYSTKIE]].concat(dzialy), stan.dzial)}</select></label>` : ''}
          <label>Status<select name="status">${opcje(ob.statusy, stan.status)}</select></label>
          ${ob.spolki && spolki && spolki.length ? `<label>Spółka<select name="spolka">${opcje([['', WSZYSTKIE]].concat(spolki.map(x => [x.kod, x.nazwa])), stan.spolka)}</select></label>` : ''}
        </form>
        <section class="karta eksport-pliki" aria-labelledby="eksport-tytul">
          <h2 id="eksport-tytul" data-eksport-tytul>${esc(tytulKarty(stan.obszar, stan.od, stan.do))}</h2>
          <p class="eksport-podsumowanie" data-eksport-podsumowanie>${bezSieci ? 'Brak sieci — liczby i pliki wymagają połączenia z serwerem.' : 'Liczę…'}</p>
          ${ob.formaty.map(f => `<div class="eksport-wiersz">
            <div class="eksport-wiersz-opis"><b>${esc(FORMATY[f].nazwa)}</b><span class="eksport-opis" data-eksport-opis="${f}">${esc(opis(stan.obszar, f, stan.od, stan.do))}</span></div>
            <button type="button" class="eksport-pobierz" data-eksport-format="${f}" aria-label="Pobierz: ${esc(FORMATY[f].nazwa)}">${ikona(FORMATY[f].ikona)}<span>Pobierz</span></button>
          </div>`).join('')}
          ${(ob.place || []).map(f => `<div class="eksport-wiersz">
            <div class="eksport-wiersz-opis"><b>${esc(FORMATY[f].nazwa)}</b><span class="eksport-opis" data-eksport-opis="${f}">${esc(opis(stan.obszar, f, stan.od, stan.do))}</span></div>
            <button type="button" class="eksport-pobierz" data-eksport-place="${f}" aria-label="Pobierz: ${esc(FORMATY[f].nazwa)}">${ikona(FORMATY[f].ikona)}<span>Pobierz</span></button>
          </div>`).join('')}
        </section>
      </div>`;
    const powiedz = (t, r) => (op.komunikat ? op.komunikat(t, r) : null);
    const f = el.querySelector('[data-eksport-filtry]');
    let nrPodsumowania = 0;
    async function odswiezPodsumowanie() {
      const pole = el.querySelector('[data-eksport-podsumowanie]');
      if (!pole || bezSieci) return;
      const a = adresPodsumowania(stan);
      if (a.blad) { pole.textContent = a.blad; return; }
      const nr = ++nrPodsumowania;
      try {
        // hala.pobierz z tylkoDane (ten sam token i te same błędy co plik) — hala.zapytaj przyjmuje tylko /api/v1/panel/…
        const r = await hala.pobierz(a.sciezka, 'podsumowanie.json', { tylkoDane: true });
        if (nr === nrPodsumowania) pole.textContent = tekstPodsumowania(stan.obszar, JSON.parse(r.tekst));
      } catch (e) {
        if (nr === nrPodsumowania) pole.textContent = global.HalaEksport.tekstBledu(e);
      }
    }
    f.addEventListener('submit', ev => ev.preventDefault());
    f.addEventListener('change', ev => {
      const pole = ev && ev.target && ev.target.name;
      if (pole === 'od' || pole === 'do') stan.wpisane = true;      // od teraz daty nie idą za „dziś” ani za zmianą obszaru
      Object.assign(stan, { od: f.od.value, do: f.do.value, osoba: f.osoba.value, dzial: f.dzial ? f.dzial.value : '', status: f.status.value,
                            spolka: f.spolka ? f.spolka.value : '' });
      for (const s of el.querySelectorAll('[data-eksport-opis]')) s.textContent = opis(stan.obszar, s.dataset.eksportOpis, stan.od, stan.do);
      el.querySelector('[data-eksport-tytul]').textContent = tytulKarty(stan.obszar, stan.od, stan.do);
      odswiezPodsumowanie();
    });
    el.querySelector('.chipy').addEventListener('click', ev => {
      const b = ev.target.closest('[data-eksport-obszar]');
      if (!b || b.dataset.eksportObszar === stan.obszar) return;
      stan.obszar = b.dataset.eksportObszar;
      rysuj(el, hala, op);
    });
    el.querySelector('.eksport-pliki').addEventListener('click', async ev => {
      const pl = ev.target.closest('[data-eksport-place]');
      if (pl && !trwa) {
        trwa = true; pl.disabled = true;
        try {
          const w = await pobierzPlace(hala, Object.assign({}, stan, { format: pl.dataset.eksportPlace }));
          powiedz(`Pobrano: ${w.nazwa_pliku}${w.bez_numeru && w.bez_numeru.length ? ` · bez numeru WAPRO pominięto: ${w.bez_numeru.join(', ')}` : ''}`, 'ok');
        } catch (e) { powiedz((e && e.message) || global.HalaEksport.tekstBledu(e), 'blad'); }
        finally { trwa = false; pl.disabled = false; }
        return;
      }
      const b = ev.target.closest('[data-eksport-format]');
      if (!b || trwa) return;
      const a = adres(Object.assign({}, stan, { format: b.dataset.eksportFormat }));
      if (a.blad) { powiedz(a.blad, 'blad'); return; }
      trwa = true;
      b.setAttribute('aria-busy', 'true');
      b.disabled = true;
      const napis = b.querySelector('span:last-child'), dawny = napis.textContent;
      napis.textContent = 'Przygotowuję…';
      try {
        const r = await hala.pobierz(a.sciezka);
        if (/\.html$/i.test(r.nazwa || '')) powiedz('Na serwerze nie ma Microsoft Edge — pobrano raport HTML. Otwórz go i wybierz Drukuj → Zapisz jako PDF.', 'ok');
        else powiedz(`Pobrano: ${r.nazwa}`, 'ok');
      } catch (e) {
        powiedz(global.HalaEksport.tekstBledu(e), 'blad');
      } finally {
        trwa = false;
        b.removeAttribute('aria-busy');
        b.disabled = false;
        napis.textContent = dawny;
      }
    });
    odswiezPodsumowanie();
    if (zestEl) rysujZestawienia(zestEl, hala, powiedz);
    // Spółki dla filtra RCP — raz; po wczytaniu przerysowanie (pole „Spółka” pojawia się samo). Starszy serwer — bez pola.
    if (ob.spolki && spolki === null && hala.zapytaj && !bezSieci) {
      spolki = [];
      hala.zapytaj('GET', '/api/v1/panel/rcp/slowniki').then(r => { spolki = (r && r.spolki) || []; if (stan.obszar === 'rcp' && el.isConnected) rysuj(el, hala, op); })
        .catch(() => { spolki = []; });
    }
  }

  /* „Zestawienia” pod kartą — ten sam układ wierszy co pliki (jak Panel SP): nazwa, jedno zdanie, menu „Pobierz ▾” (GKPliki: Excel, PDF,
     Word, CSV z tego samego CSV z serwera — HalaEksport.pobierzZestawienie). Okres = filtry Od/Do okna. */
  function rysujZestawienia(el, hala, powiedz) {
    const E = global.HalaEksport;
    const moje = E.dlaRol((hala.pracownik && hala.pracownik.role) || []);
    if (!moje.length) { el.innerHTML = ''; return; }
    const pobierz = rodzaj => (global.GKPliki
      ? global.GKPliki.menu({ grupy: [{ co: rodzaj, formaty: ['xlsx', 'pdf', 'docx', 'csv'] }] })
      : `<button type="button" class="eksport-pobierz" data-zestawienie-csv="${rodzaj}">${ikona('pobierz')}<span>Pobierz</span></button>`);
    el.innerHTML = `<section class="karta eksport-pliki eksport-zestawienia" aria-label="Zestawienia">
      ${moje.map(r => `<div class="eksport-wiersz" data-zestawienie="${r}">
        <div class="eksport-wiersz-opis"><b>${esc(E.RODZAJE[r].nazwa)}</b><span class="eksport-opis">${esc(E.RODZAJE[r].opis || '')}</span></div>
        ${pobierz(r)}
      </div>`).join('')}
    </section>`;
    // Element zostaje między rysowaniami (chip obszaru, zmiana dnia) — słuchacz raz, obsługa zawsze z bieżącym hala i komunikatem.
    el._eksportZrob = (rodzaj, format) => E.pobierzZestawienie(hala, rodzaj, stan.od, stan.do, format, powiedz);
    if (global.GKPliki) global.GKPliki.podepnij(el, w => el._eksportZrob(w.co, w.format));
    if (!el._eksportPodpiete) {
      el._eksportPodpiete = true;
      el.addEventListener('click', ev => {
        const b = ev.target.closest && ev.target.closest('[data-zestawienie-csv]');
        if (b) el._eksportZrob(b.dataset.zestawienieCsv, 'csv');
      });
    }
  }

  const PanelEksport = { OBSZARY, FORMATY, OPISY, WSZYSTKIE, okresDomyslny, formaty, adres, opis, nazwaPliku, tytulKarty, tekstPodsumowania,
                        adresPodsumowania, adresPlace, ODMOWA_BEZ_SPOLKI, rysuj, stan };
  global.PanelEksport = PanelEksport;
  if (typeof module !== 'undefined' && module.exports) module.exports = PanelEksport;
})(typeof window !== 'undefined' ? window : globalThis);
