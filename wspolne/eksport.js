/* Panel Zarządczy GK — wspólny pasek „Pobierz CSV” (D32: zestawienia do Excela dla kierowników).

   Panel (Raporty), UR (KPI) i KJ (Pareto) rysują ten sam pasek. R3 (właściciel 2026-11-09): zestawienia CSV ma tylko
   kierownik zakładu i administrator — lider UR i kierownik KJ ich nie pobierają (pasek się nie rysuje; hub na razie tylko
   loguje, hala.py → polityka_kpi_csv):
       HalaEksport.rysuj(el, hala, { rodzaje: ['awarie'], komunikat })   // rodzaje: podzbiór HalaEksport.RODZAJE
   Rodzaje, których osoba nie może pobrać, pasek pomija (HalaEksport.dlaRol) — hub i tak sprawdza rolę (403).
   Okres domyślnie: ten miesiąc w czasie zakładu, liczony przy KAŻDYM rysowaniu (HalaEksport.wybor). Wybór (rodzaj i daty
   wpisane ręcznie) pamiętamy w pamięci strony, bo ekrany UR i KJ przerysowują się przy każdym zdarzeniu z hali.
   Plik pobiera hala.pobierz (token w nagłówku, nie w adresie).
   Bez sieci nie ma czego pobrać — pasek mówi to od razu („Potrzebne połączenie z hubem”). Wygląd: hala.css → .hala-eksport. */

(function (global) {
  'use strict';

  // R3 (2026-11-09): wszystkie rodzaje tylko dla kierownika zakładu (admin może wszystko). Hub (EKSPORTY w hala.py) na
  // razie przepuszcza też liderów UR i kierowników KJ — tylko z ostrzeżeniem w dzienniku (starsze telefony); aplikacje ich już nie pytają.
  const RODZAJE = {
    awarie: { nazwa: 'Awarie', role: ['kierownik'] },
    zlecenia: { nazwa: 'Zadania', role: ['kierownik'] },
    zmiany: { nazwa: 'Zmiany i zadania cykliczne', role: ['kierownik'] },
    proby: { nazwa: 'Próby KJ', role: ['kierownik'] },
    partie: { nazwa: 'Partie brakowe', role: ['kierownik'] },
    bhp: { nazwa: 'Zgłoszenia BHP', role: ['kierownik'] },      // D59 — hub miał ten rodzaj, pasek „Do Excela” go nie pokazywał
  };

  function dlaRol(role, rodzaje) {
    const moje = role || [];
    return (rodzaje || Object.keys(RODZAJE)).filter(r => RODZAJE[r] && (moje.includes('admin') || RODZAJE[r].role.some(x => moje.includes(x))));
  }

  const dwa = n => String(n).padStart(2, '0');
  /* Domyślny okres: od 1. dnia bieżącego miesiąca do dziś (daty zakładu, nie telefonu). */
  function okres(teraz) {
    const l = global.Hala.lokalny(teraz);
    return { od: `${l.rok}-${dwa(l.miesiac)}-01`, do: `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}` };
  }

  /* Adres zestawienia albo błąd po polsku (czysta funkcja — testy: reduktor-testy.js). */
  function adres(rodzaj, od, do_) {
    if (!RODZAJE[rodzaj]) return { blad: 'Wybierz, co pobrać.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(od || '') || !/^\d{4}-\d{2}-\d{2}$/.test(do_ || '')) return { blad: 'Podaj daty od i do.' };
    if (od > do_) return { blad: 'Data „od” jest po dacie „do”.' };
    return { sciezka: `/api/v1/eksport/${rodzaj}.csv?od=${od}&do=${do_}`, plik: `gk-${rodzaj}-${od}-${do_}.csv` };
  }

  /* Co pokazać w pasku: zapamiętany wybór + DZISIEJSZY domyślny okres dla dat, których osoba nie wpisała. Wcześniej
     okres liczony raz przy pierwszym rysowaniu zostawał na zawsze — Panel otwarty przez noc (monitor, sesja 90 dni)
     albo przez koniec miesiąca dalej podsuwał wczorajsze „do” i stary miesiąc (przegląd 2026-10-07). Datę wpisaną
     ręcznie (wpisane.od / wpisane.do) zostawiamy — przerysowanie po zdarzeniu z hali nie może jej skasować. */
  function wybor(zapisany, teraz, moje) {
    const z = zapisany || {}, wpisane = { od: !!(z.wpisane && z.wpisane.od), do: !!(z.wpisane && z.wpisane.do) };
    const dzis = okres(teraz);
    const lista = moje || [];
    return { rodzaj: lista.includes(z.rodzaj) ? z.rodzaj : lista[0], od: wpisane.od ? z.od : dzis.od,
             do: wpisane.do ? z.do : dzis.do, wpisane };
  }

  /* Komunikat po nieudanym pobraniu (czysta funkcja — testy: reduktor-testy.js). e.odHuba === false: odpowiedź spoza huba
     (Cloudflare 530 przy zgaszonym tunelu, bramka 502) — to też brak połączenia; wcześniej człowiek widział „HTTP 530”. */
  const tekstBledu = e => (!e || e instanceof TypeError || !e.kod || e.odHuba === false
    ? 'Pobieranie wymaga połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.' : e.message);

  const stan = new Map();          // klucz paska → { rodzaj, od, do, wpisane: {od, do} }
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function rysuj(el, hala, opcje) {
    if (!el) return;
    const o = Object.assign({ rodzaje: Object.keys(RODZAJE), komunikat: null }, opcje || {});
    const moje = dlaRol(hala.pracownik && hala.pracownik.role, o.rodzaje);
    if (!moje.length) { el.innerHTML = ''; return; }
    const klucz = o.rodzaje.join(',');
    const s = wybor(stan.get(klucz), hala.teraz(), moje);
    stan.set(klucz, s);
    el.innerHTML = `
      <form class="hala-eksport" aria-label="Pobierz zestawienie CSV">
        <b class="hala-eksport-tytul">Do Excela</b>
        ${moje.length > 1 ? `<select name="rodzaj" aria-label="Co pobrać">${moje.map(r =>
          `<option value="${r}" ${r === s.rodzaj ? 'selected' : ''}>${esc(RODZAJE[r].nazwa)}</option>`).join('')}</select>`
          : `<span>${esc(RODZAJE[moje[0]].nazwa)}</span>`}
        <label>od <input type="date" name="od" value="${esc(s.od)}"></label>
        <label>do <input type="date" name="do" value="${esc(s.do)}"></label>
        ${global.GKPliki
          // Właściciel 2026-12-10 (decyzja 4): jedno menu „Pobierz ▾” — Excel, PDF, Word i dotychczasowy CSV (ten sam plik co „Pobierz CSV”).
          // Excel/PDF/Word robi przeglądarka z tego samego CSV z serwera (hala.pobierz … tylkoDane) — dane i uprawnienia te same.
          ? global.GKPliki.menu({ grupy: [{ co: 'zestawienie', formaty: ['xlsx', 'pdf', 'docx', 'csv'] }] })
          : `<button type="submit" class="glowny">${global.GKIkony ? `<span class="ik">${global.GKIkony.html('pobierz', 16)}</span>` : ''}Pobierz CSV</button>`}
        <span class="hala-eksport-uwaga">${hala.polaczenie && hala.polaczenie.online === false ? 'Brak sieci — pobieranie wymaga połączenia z serwerem.' : 'Wymaga połączenia z serwerem.'}</span>
      </form>`;
    const f = el.querySelector('form');
    f.addEventListener('change', ev => {
      const wpisane = Object.assign({}, (stan.get(klucz) || {}).wpisane);
      const pole = ev && ev.target && ev.target.name;
      if (pole === 'od' || pole === 'do') wpisane[pole] = true;      // od teraz ta data nie idzie za „dziś”
      stan.set(klucz, { rodzaj: f.rodzaj ? f.rodzaj.value : moje[0], od: f.od.value, do: f.do.value, wpisane });
    });
    const powiedz = (t, r) => (o.komunikat ? o.komunikat(t, r) : null);
    /* format: 'csv' (plik z serwera bez zmian) albo 'xlsx' / 'pdf' / 'docx' (GKPliki z tego samego CSV). */
    async function pobierzFormat(format) {
      const w = stan.get(klucz);
      const a = adres(w.rodzaj, w.od, w.do);
      if (a.blad) { powiedz(a.blad, 'blad'); return; }
      let r;
      try {
        if (format === 'csv') { await hala.pobierz(a.sciezka, a.plik); powiedz(`Pobrano: ${a.plik}`, 'ok'); return; }
        r = await hala.pobierz(a.sciezka, a.plik, { tylkoDane: true });
      } catch (e) { powiedz(tekstBledu(e), 'blad'); return; }
      try {
        const z = await global.GKPliki.zapisz(format, dokument(w.rodzaj, w.od, w.do, r.tekst), a.plik.replace(/\.csv$/, ''));
        if (!z.druk) powiedz(`Pobrano: ${z.nazwa}`, 'ok');
      } catch (e) { powiedz((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
    }
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const b = f.querySelector('button[type="submit"]');
      if (b) b.disabled = true;
      try { await pobierzFormat('csv'); } finally { if (b) b.disabled = false; }
    });
    if (global.GKPliki) global.GKPliki.podepnij(el, x => pobierzFormat(x.format));
  }

  /* Dokument (GKPliki) z CSV zestawienia: tytuł „Awarie — 01.12.2026–10.12.2026”, jedna tabela z typami kolumn zgadniętymi z wartości
     (liczby, daty). Czysta funkcja — testy: wspolne/testy/pliki-testy.js. */
  function dokument(rodzaj, od, do_, tekstCsv, kiedy) {
    const P = global.GKPliki;
    const nazwa = (RODZAJE[rodzaj] || { nazwa: rodzaj }).nazwa;
    const t = P.tabelaZCsv(tekstCsv, { nazwa });
    t.pusto = 'Brak pozycji w tym okresie.';
    return { tytul: `${nazwa} — ${P.dataPl(od)}–${P.dataPl(do_)}`, podtytul: P.podpis('Panel Zarządczy GK', kiedy), bloki: [t] };
  }

  global.HalaEksport = { RODZAJE, dlaRol, okres, wybor, adres, rysuj, tekstBledu, dokument };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaEksport;
})(typeof window !== 'undefined' ? window : globalThis);
