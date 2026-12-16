/* global GKKamery */
/* Panel Zarządczy GK — zakładka „Kamery” (2026-12-14): podgląd na żywo z rejestratorów zakładu. Cały ekran rysuje wspólny moduł
   ../wspolne/gk-kamery.js (ten sam w Panelu SP); tu tylko podłączenie do huba. Widzą: Prezes i Menedżer — wszystkie włączone kamery,
   Kierownik zakładu — kamery „Panel GK”. Serwer sprawdza to przy każdym zapytaniu (gk_kamery.widzi), menu tylko to odbija. */
(() => {
  'use strict';
  const P = window.Panel;
  const { hala } = P;
  let ekran = null, el = null, kto = null;

  function rysuj(korzen) {
    const ja = (hala.pracownik && hala.pracownik.id) || '';
    if (ekran && el && korzen.contains(el) && kto === ja) { ekran.odswiez(); return; }
    if (ekran) ekran.zamknij();                       // inna osoba na tym samym ekranie — lista i pamięć filtrów od nowa
    // Przegląd 15.12 (A1): ta sama rama co RCP i Statystyki — karta z tytułem, margines widoku w panel.css (.kamery-widok).
    korzen.innerHTML = '<section class="kamery" aria-labelledby="t-kamery"><h2 id="t-kamery">Kamery</h2></section>';
    el = document.createElement('div');
    korzen.firstChild.appendChild(el);
    kto = ja;
    ekran = GKKamery.ekran(el, {
      lista: () => hala.zapytaj('GET', '/api/v1/panel/kamery'),
      obraz: (id, co, o) => hala.kamera(`/api/v1/panel/kamery/${id}/${co}${o && o.hd ? '?jakosc=hd' : ''}`, o),
      komunikatBledu: e => (e && e.odHuba && e.message) ? e.message : P.komunikatBledu(e),
      pamiec: { czytaj: () => localStorage.getItem('hala.panel.kamery.' + ja), zapisz: t => localStorage.setItem('hala.panel.kamery.' + ja, t) }
    });
  }

  P.widoki.kamery = { rysuj };
})();
