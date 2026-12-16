/* global GKKamery */
/* GK Trasy (Panel Zarządczy SP) — ekran „Kamery” (2026-12-14): podgląd na żywo z rejestratora Strefy Płyt (SP Wolsztyn).
   Cały ekran rysuje wspólny moduł gk-kamery.js (kopia 1:1 z huba, ten sam w Panelu GK); tu tylko podłączenie do serwera Tras.
   Obraz: przeglądarka → ten program (/api/kamery/…) → hub w Panelu Zarządczym GK → rejestrator w sieci firmowej. Kto widzi którą
   kamerę, liczy hub z ról osoby w Panelu GK: Szef Sprzedaży — kamery „Panel SP”, Menedżer — wszystkie włączone. Konto tylko
   z tego programu kamer nie widzi (menuDlaRoli chowa pozycję, serwer i tak odmawia). Nic nie zapisujemy w pamięci telefonu. */

EKRANY.kamery = {
  tytul: 'Kamery',
  tylkoAdministrator: true,
  async rysuj(pole) {
    const kto = (stan.uz && stan.uz.id) || '';
    if (EKRANY.kamery._ekran && EKRANY.kamery._pole === pole && pole.contains(EKRANY.kamery._el) && EKRANY.kamery._kto === kto) {
      EKRANY.kamery._ekran.odswiez();
      return;
    }
    if (EKRANY.kamery._ekran) EKRANY.kamery._ekran.zamknij();
    pole.innerHTML = '';
    const el = document.createElement('div');
    pole.appendChild(el);
    Object.assign(EKRANY.kamery, { _pole: pole, _el: el, _kto: kto });
    EKRANY.kamery._ekran = GKKamery.ekran(el, {
      lista: () => API.get('/api/kamery'),
      // Surowy fetch (strumień wideo) — token w nagłówku, nigdy w adresie; bez pamięci podręcznej i bez limitu czasu strumienia.
      async obraz(id, co, o) {
        await adresDanychGotowy();
        const naglowki = {};
        if (stan.token) naglowki.Authorization = 'Bearer ' + stan.token;
        const odp = await fetch(API_BAZA + '/api/kamery/' + encodeURIComponent(id) + '/' + co + (o && o.hd ? '?jakosc=hd' : ''),
          { headers: naglowki, cache: 'no-store', signal: o && o.signal });
        if (odp.status === 401) { sesjaWygasla(); throw new Error('Sesja wygasła — zaloguj się ponownie'); }
        if (!odp.ok) {
          let d = null;
          try { d = await odp.json(); } catch (e) { d = null; }
          const b = new Error((d && d.blad) || `Błąd serwera (${odp.status})`);
          b.kod = odp.status;
          throw b;
        }
        return odp;
      },
      komunikatBledu: e => (e && e.message) || 'Nie udało się wczytać kamer.',
      // Ten sam klucz co dotąd ('gk-trasy.kamery.<id>'): Pamiec dokłada przedrostek 'gk-trasy.' (15.12).
      pamiec: { czytaj: () => Pamiec.czytaj('kamery.' + kto), zapisz: t => Pamiec.zapisz('kamery.' + kto, t) }
    });
  }
};
