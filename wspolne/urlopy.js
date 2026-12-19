/* Urlopy zespołu — jeden ekran dla Panelu Zarządczego GK (Administracja → Urlopy) i aplikacji GK Utrzymanie Ruchu i GK Kontrola Jakości
   („Więcej” → Urlopy zespołu: lider UR, kierownik KJ, Menedżer). Właściciel 2026-11-26: ten sam ekran co w Panelu, wspólny kod — nie kopia.

   Zapis: słownik `urlopy` ({osoba, od, do, uwagi?} — `do` włącznie, D55) przez hala.zapisz (kolejka offline jak każdy zapis). Skutki: hub nie zleca
   tej osobie zapisanych zleceń, jej zlecenia widzi cały dział, statystyki pomijają te dni. Kto komu wpisuje — R5 (D82): lider UR i kierownik KJ tylko
   osobom ze swojego działu, Kierownik i Menedżer wszystkim; reguła jest w hubie (blad_urlopu_osoby), lista osób tylko ją odzwierciedla.
   Czyste funkcje: Hala.urlopyLista, Hala.osobyDoUrlopow, Hala.urlopZFormularza (hala.js — testy w reduktor-testy.js i widok-testy Panelu).

   HalaUrlopy.rysuj(el, hala, {
     komunikat(tekst, rodzaj),           // 'ok' | 'blad' — dymek aplikacji
     potwierdz(tytul, tresc, tak),       // własne okno pytania aplikacji → Promise<bool>
     komunikatBledu(e),                  // tekst błędu zapisu po polsku
     odswiez(),                          // przerysowanie po zapisie (Panel: P.narysuj)
     klasaWiersza,                       // klasa karty wiersza: Panel 'zlecenie', UR/KJ 'karta' (domyślnie)
     tytul,                              // nagłówek ekranu (UR/KJ: „Urlopy zespołu”; Panel bez — ma chip „Urlopy”)
   }) */
(function (global) {
  'use strict';

  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Daty urlopu po polsku (przegląd 2026-12-05, runda 2 — było „2026-12-21 – 2026-12-23”): „21–23 grudnia 2026”,
     „21 grudnia – 3 stycznia 2027” przez rok z oboma latami, jeden dzień „21 grudnia 2026”. Nie data ISO — zostaje, jak jest. */
  const MIESIACE = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
  function zakresDat(od, doDnia) {
    const czesci = t => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); return m ? [+m[1], +m[2], +m[3]] : null; };
    const a = czesci(od), b = czesci(doDnia || od);
    if (!a || !b) return [od, doDnia].filter(Boolean).join(' – ');
    const dm = x => `${x[2]} ${MIESIACE[x[1] - 1]}`;
    if (a.join() === b.join()) return `${dm(a)} ${a[0]}`;
    if (a[0] === b[0] && a[1] === b[1]) return `${a[2]}–${b[2]} ${MIESIACE[a[1] - 1]} ${a[0]}`;
    if (a[0] === b[0]) return `${dm(a)} – ${dm(b)} ${a[0]}`;
    return `${dm(a)} ${a[0]} – ${dm(b)} ${b[0]}`;
  }

  /* Audyt po aktualizacji 2 (18.12): wpis bez rodzaju (sprzed 14.12) — bez plakietki; wcześniej pusta plakietka „—”. Filtr „— bez rodzaju —”
     zostaje. */
  function wiersze(lista, klasa) {
    return lista.map(u => `<article class="${esc(klasa)} hala-urlop ${u.stan === 'minal' ? 'wyslane' : ''}" data-kod="${esc(u.kod)}">
          <div class="opis"><div class="tytul"><b>${esc(u.nazwa)}</b></div>
            <div class="szczegoly"><span class="znacznik ${u.stan === 'trwa' ? 'uwaga' : 'neutral'}">${esc(u.opis)}</span>
              <span>${esc(zakresDat(u.od, u.do))}</span>${u.rodzaj ? `<span class="znacznik neutral">${esc(u.rodzajNazwa)}</span>` : ''}${u.uwagi ? `<span>· ${esc(u.uwagi)}</span>` : ''}</div></div>
          <div class="akcje"><button type="button" class="maly" data-akcja="usun">Usuń</button></div>
        </article>`).join('') || '<p class="pusto">Brak urlopów.</p>';
  }

  function rysuj(el, hala, opcje) {
    const H = global.Hala;
    const o = opcje || {};
    const klasa = o.klasaWiersza || 'karta';
    const dzialy = ((hala.kontrakt && hala.kontrakt.stale) || {}).dzialy || [];
    const osoby = H.osobyDoUrlopow(hala.pracownicy, hala.pracownik, dzialy);
    const swoi = new Set(osoby.map(p => p.id));
    const wszystkie = H.urlopyLista(hala.slowniki, hala.pracownicy, hala.teraz()).filter(u => swoi.has(u.osoba));
    // 14.12 (właściciel, jak iMAG): filtr po rodzaju (kreska = wpisy bez rodzaju, sprzed 14.12). Stan w elemencie — przetrwa przerysowanie.
    const filtrRodzaju = () => (el.querySelector('[data-filtr-rodzaju]') || {}).value || '';
    const lista = () => { const r = filtrRodzaju(); return !r ? wszystkie : wszystkie.filter(u => (r === '-' ? !u.rodzaj : u.rodzaj === r)); };
    const RODZAJE = H.RODZAJE_URLOPU || [];
    // Aplikacje przerysowują ekran przy każdym zdarzeniu — formularz zostaje (wpisane daty), odświeżamy tylko listę.
    const jest = el.querySelector('#formularz-urlopu');
    if (jest) { const l = el.querySelector('.lista-urlopow'); const h = wiersze(lista(), klasa); if (l.innerHTML !== h) l.innerHTML = h; return; }
    const dzis = H.dzienZakladu(hala.teraz());
    el.innerHTML = `${o.tytul ? `<h1>${esc(o.tytul)}</h1>` : ''}<section class="urlopy hala-urlopy">
      <p class="slaby opis-widoku">W czasie urlopu serwer nie zleca osobie zapisanych zadań, jej zadania widzi cały dział,
        a statystyki osoby pomijają te dni.${H.dzialyKierownika(hala.pracownik && hala.pracownik.role, dzialy) !== null ? ' Wpisujesz urlopy osób ze swojego działu; pozostałym wpisuje je Kierownik.' : ''}</p>
      <form id="formularz-urlopu" class="urlop-formularz" autocomplete="off" novalidate>
        <label>Osoba<select name="osoba" required><option value="">— wybierz —</option>${osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('')}</select></label>
        <label>Od<input name="od" type="date" required value="${esc(dzis)}"></label>
        <label>Do (włącznie)<input name="do" type="date" required value="${esc(dzis)}"></label>
        <label>Rodzaj<select name="rodzaj"><option value="">— bez rodzaju —</option>${RODZAJE.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select></label>
        <label>Uwagi (opcjonalnie)<input name="uwagi" maxlength="500" placeholder="np. ślub brata"></label>
        <button type="submit" class="glowny">+ Dodaj urlop</button>
        <p class="blad" role="alert" hidden></p>
      </form>
      ${RODZAJE.length ? `<div class="urlopy-filtr"><label>Pokaż rodzaj<select data-filtr-rodzaju><option value="">— wszystkie —</option>${RODZAJE.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}<option value="-">— bez rodzaju —</option></select></label></div>` : ''}
      <div class="lista lista-urlopow">${wiersze(lista(), klasa)}</div>
    </section>`;
    const f = el.querySelector('#formularz-urlopu');
    const sf = el.querySelector('[data-filtr-rodzaju]');
    if (sf) sf.addEventListener('change', () => rysuj(el, hala, opcje));      // ten sam rysuj — formularz jest, więc tylko lista
    const odswiez = () => { if (o.odswiez) o.odswiez(); };
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const w = H.urlopZFormularza({ osoba: f.osoba.value, od: f.od.value, do: f.do.value, uwagi: f.uwagi.value, rodzaj: f.rodzaj ? f.rodzaj.value : '' }, hala.slowniki);
      const blad = f.querySelector('.blad');
      if (w.bledy.length) { blad.textContent = w.bledy.join(' '); blad.hidden = false; return; }
      blad.hidden = true;
      try {
        await hala.zapisz('slownik.zapisany', `urlopy/${w.kod}`, { slownik: 'urlopy', klucz: w.kod, wartosc: w.wartosc });
        if (o.komunikat) o.komunikat('Urlop zapisany', 'ok');
        odswiez();
      } catch (e) { blad.textContent = o.komunikatBledu ? o.komunikatBledu(e) : String((e && e.message) || e); blad.hidden = false; }
    });
    el.querySelector('.lista-urlopow').addEventListener('click', async ev => {
      const b = ev.target.closest('[data-akcja="usun"]');
      if (!b) return;
      const kod = b.closest('[data-kod]').dataset.kod;
      if (o.potwierdz && !(await o.potwierdz('Usunąć urlop?', 'Zadania tej osoby wrócą od razu.', 'Usuń'))) return;
      try {
        await hala.zapisz('slownik.usuniety', `urlopy/${kod}`, { slownik: 'urlopy', klucz: kod });
        if (o.komunikat) o.komunikat('Usunięto', 'ok');
        odswiez();
      } catch (e) { if (o.komunikat) o.komunikat(o.komunikatBledu ? o.komunikatBledu(e) : String((e && e.message) || e), 'blad'); }
    });
  }

  global.HalaUrlopy = { rysuj, zakresDat, wiersze };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaUrlopy;
})(typeof window !== 'undefined' ? window : globalThis);
