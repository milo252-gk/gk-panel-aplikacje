/* Panel Zarządczy GK — urlopy pracowników (D55, właściciel 2026-10-13: „opcja dodania urlopu dla pracownika — żeby nie
   psuć mu statystyk i tymczasowo zawiesić jego zadania”). Administracja → Urlopy.

   Od 2026-11-26 ekran jest wspólny z „Urlopy zespołu” w GK Utrzymanie Ruchu i GK Kontrola Jakości (właściciel: ten sam ekran, nie kopia):
   wygląd i zapis — wspolne/klient/urlopy.js (HalaUrlopy), czyste funkcje — hala.js (Hala.urlopyLista, Hala.urlopZFormularza,
   Hala.osobyDoUrlopow; W.* w widok.js to te same funkcje). Tu tylko podpięcie do Panelu (dymek, okno pytania, przerysowanie). */

(() => {
  'use strict';
  const P = window.Panel;

  function rysuj(el) {
    if (!window.HalaUrlopy) { el.innerHTML = '<p class="slaby">Odśwież stronę, żeby zobaczyć urlopy.</p>'; return; }
    window.HalaUrlopy.rysuj(el, P.hala, { klasaWiersza: 'zlecenie', komunikat: (t, r) => P.komunikat(t, r), potwierdz: (...a) => P.potwierdz(...a),
                                         komunikatBledu: e => P.komunikatBledu(e), odswiez: () => P.narysuj() });
    /* P21 (audyt 10.12, decyzja właściciela): wnioski urlopowe z terminala i pula urlopu są w RCP → Wnioski urlopowe — tu tylko droga do nich
       (dla tych, którzy widzą RCP: kierownik zakładu, Menedżer). Ekran urlopów jest wspólny (HalaUrlopy) — link dokłada Panel. */
    const rcp = document.querySelector('.zakladki [data-widok="rcp"]');
    const opis = el.querySelector('.hala-urlopy > .opis-widoku');
    if (rcp && !rcp.hidden && opis && !el.querySelector('.urlopy-wnioski-rcp') && P.widoki.rcp && P.widoki.rcp.otworz) {
      opis.insertAdjacentHTML('afterend', '<p class="slaby urlopy-wnioski-rcp">Wnioski urlopowe z terminala i pula urlopu: '
        + '<button type="button" class="link-przycisk" data-wnioski-rcp>RCP → Wnioski urlopowe</button>. Zatwierdzony wniosek wpisze się tu sam.</p>');
      el.querySelector('[data-wnioski-rcp]').addEventListener('click', () => P.widoki.rcp.otworz('wnioski'));
    }
  }

  P.widoki.urlopy = { rysuj };
})();
