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
    zastepstwoMagazynu(el);
  }

  /* D113 (właściciel 18.12): na I zmianie Magazynu pracuje tylko Lider Magazynu, na II i III — tylko konto magazynierów. „Zastępstwo w magazynie
     dziś” (Kierownik zakładu, Menedżer) odblokowuje obie strony do końca dzisiejszego dnia zmian Magazynu. Stan i zapis — hub
     (GET/POST /api/v1/panel/zastepstwo-magazynu, rolę sprawdza serwer); tu karta w stylu wiersza urlopu, wstawiana raz (rysuj woła się
     przy każdym zdarzeniu). Urlop Lidera Magazynu wpisany niżej sam wpuszcza konto magazynierów na I zmianę. */
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const godzina = t => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }); };

  function trescZastepstwa(z) {
    const wl = !!(z && z.wlaczone);
    const kto = wl && z.kto_nazwa ? `${esc(z.kto_nazwa)}, ${esc(godzina(z.kiedy))}` : '';
    return `<div class="opis"><div class="tytul"><b>Zastępstwo w magazynie dziś</b></div>
        <div class="szczegoly"><span class="znacznik ${wl ? 'uwaga' : 'neutral'}">${wl ? 'włączone' : 'wyłączone'}</span>${kto ? `<span>${kto}</span>` : ''}
          ${z && z.regula === false ? '<span class="znacznik neutral">reguła zmian wyłączona na serwerze</span>' : ''}</div>
        <p class="slaby">Na I zmianie magazyn prowadzi Lider Magazynu, na II i III — konto magazynierów. Zastępstwo wpuszcza obie strony
          do końca dzisiejszego dnia. Urlop Lidera Magazynu (niżej) sam wpuszcza konto magazynierów na I zmianę.</p></div>
      <div class="akcje">${z ? `<button type="button" class="maly${wl ? '' : ' glowny'}" data-zastepstwo="${wl ? 'wylacz' : 'wlacz'}">${wl ? 'Wyłącz' : 'Włącz'}</button>` : ''}</div>`;
  }

  async function zastepstwoMagazynu(el) {
    const role = (P.hala.pracownik && P.hala.pracownik.role) || [];
    if (!role.some(r => r === 'kierownik' || r === 'admin') || !P.hala.zapytaj) return;
    const sekcja = el.querySelector('.hala-urlopy');
    if (!sekcja || el.querySelector('.zastepstwo-magazynu')) return;
    const opis = sekcja.querySelector('.urlopy-wnioski-rcp') || sekcja.querySelector('.opis-widoku');
    if (!opis) return;
    opis.insertAdjacentHTML('afterend', `<article class="zlecenie zastepstwo-magazynu" aria-live="polite">${trescZastepstwa(null)}</article>`);
    const karta = el.querySelector('.zastepstwo-magazynu');
    const pokaz = z => { karta.innerHTML = trescZastepstwa(z); };
    try { pokaz(await P.hala.zapytaj('GET', '/api/v1/panel/zastepstwo-magazynu')); } catch (e) { karta.remove(); return; }
    karta.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-zastepstwo]');
      if (!b) return;
      const wlacz = b.dataset.zastepstwo === 'wlacz';
      if (wlacz && !(await P.potwierdz('Włączyć zastępstwo w magazynie?',
        'Do końca dzisiejszego dnia na każdej zmianie zalogują się i Lider Magazynu, i konto magazynierów.', 'Włącz'))) return;
      b.disabled = true;
      try {
        pokaz(await P.hala.zapytaj('POST', '/api/v1/panel/zastepstwo-magazynu', { wlaczone: wlacz }));
        P.komunikat(wlacz ? 'Zastępstwo w magazynie włączone do końca dnia' : 'Zastępstwo w magazynie wyłączone', 'ok');
      } catch (e) { b.disabled = false; P.komunikat(P.komunikatBledu(e), 'blad'); }
    });
  }

  P.widoki.urlopy = { rysuj };
})();
