/* Awarie w Kontroli Jakości (właściciel 2026-12-19: „Awarie też powinny być dostępne… dla kontroli jakości… na pasku na dole”).
   Ekran jak „Awarie” w GK Produkcja, w wersji kontrolera: na górze zgłoszenie (wybór maszyny albo skan kodu QR — to samo okno
   HalaDzialania.zglosAwarie co w menu maszyny), pod nim aktywne awarie zakładu (tylko odczyt — naprawia Utrzymanie Ruchu), na dole
   „Moje zgłoszenia” (HalaDzialania.mojeZgloszenia). Bez nowych zdarzeń i adresów: awaria.zgloszona kontroler i kierownik KJ mieli już. */

(function (KJ) {
  'use strict';

  const global = window;
  const { hala, W, esc } = KJ;

  function karta(a) {
    return `<div class="karta awaria-kj${a.stoi ? ' stoi' : ''}" data-awaria="${esc(a.id)}">
      <div class="wiersz"><span class="znacznik ${a.stoi ? 'alarm' : 'uwaga'}">${esc(a.priorytet || 'Awaria')}</span>
        ${a.numer ? `<span class="slaby">${esc(a.numer)}</span>` : ''}
        <span class="slaby">${esc(hala.etykieta('awaria', a.status))}</span></div>
      <b class="tytul">${esc(a.maszyna)}</b>
      <div class="slaby">${a.odMs === null ? '' : `Od zgłoszenia: ${esc(global.Hala.formatCzasu(a.odMs))}`}${a.mechanik ? ` · ${esc(a.mechanik)}` : ''}</div>
      ${a.opis ? `<p class="opis">${esc(a.opis)}</p>` : ''}
    </div>`;
  }

  KJ.ekran('awarie', {
    rysuj(el) {
      const sl = hala.slowniki || {}, stale = (hala.kontrakt && hala.kontrakt.stale) || {};
      const maszyny = Object.entries(sl.maszyny || {}).filter(([, m]) => m && m.aktywny !== false)
        .sort((a, b) => String(a[1].nazwa || a[0]).localeCompare(String(b[1].nazwa || b[0]), 'pl'));
      const lista = W.aktywneAwarie(hala.obiekty('awaria'), { slowniki: sl, priorytety: stale.priorytety, pracownicy: hala.pracownicy, teraz: hala.teraz() });
      const wybrana = el.querySelector('select[name=maszyna]');
      const poprzednia = wybrana ? wybrana.value : '';
      el.innerHTML = `
        <div class="tytul-ekranu"><h1>Awarie</h1></div>
        ${KJ.mozna('awaria.zgloszona') ? `<form class="karta zglos-awarie" data-zglos-awarie autocomplete="off">
          <label>Maszyna<select name="maszyna" required><option value="">— wybierz —</option>
            ${maszyny.map(([kod, m]) => `<option value="${esc(kod)}">${esc(m.nazwa || kod)}</option>`).join('')}</select></label>
          <div class="przyciski-formularza"><button type="button" data-skanuj>Skanuj kod maszyny</button><button type="submit" class="alarm">Zgłoś awarię</button></div>
        </form>` : ''}
        <h2>Aktywne awarie${lista.length ? ` <span class="slaby">(${lista.length})</span>` : ''}</h2>
        <div class="lista">${lista.map(karta).join('') || '<p class="pusto">Brak aktywnych awarii.</p>'}</div>
        <div data-moje-zgloszenia></div>`;
      const f = el.querySelector('[data-zglos-awarie]');
      if (f) {
        if (poprzednia) f.maszyna.value = poprzednia;
        const gotowe = t => KJ.komunikat(t, 'ok');
        f.addEventListener('submit', ev => {
          ev.preventDefault();
          if (!f.maszyna.value) { f.maszyna.focus(); return; }
          global.HalaDzialania.zglosAwarie(hala, f.maszyna.value, { gotowe });
        });
        f.querySelector('[data-skanuj]').addEventListener('click', () => global.HalaDzialania.skanujMaszyne(hala, {
          komunikat: t => KJ.komunikat(t, 'blad'), zlecenia: () => ({ dzial: 'kj' }), otworzZlecenia: () => KJ.idz('zlecenia') }));
      }
      global.HalaDzialania.mojeZgloszenia(el.querySelector('[data-moje-zgloszenia]'), hala);
    },
  });
})(window.KJ);
