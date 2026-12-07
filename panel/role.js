/* Panel Zarządczy GK — „Role i uprawnienia” (Administracja → Role i uprawnienia; administrator i kierownik zakładu — od 2026-11-17, dawniej każdy z „Więcej”).

   Właściciel 2026-10-27: „zdefiniuj, jakie dostępy i do jakich opcji mają poszczególne role, żeby trzymać ten standard.
   Niech będzie to opisane w samej aplikacji.” Tabela jest liczona z kontraktu (W.uprawnienia): role zapisane w zdarzeniach,
   słownikach i aplikacjach plus katalog funkcji stale.uprawnienia — to samo, co egzekwuje serwer. Na górze zasady standardu,
   pod nimi opis ról, a niżej funkcje w grupach: ✓ wolno, ◐ tylko w swoim dziale, — nie. Swoja rola jest podświetlona.

   K-P12 (wybór właściciela 2026-12-07): zwykła część Administracji (jak Maszyny czy Logowania), nie osobne okno — chip wyglądał jak
   pozostałe, a jako jedyny otwierał okno, w którym tabela się nie mieściła (komputer: 8 z 13 ról, telefon: jedna). Komputer: tabela na
   całą szerokość z wąskimi kolumnami (nazwy ról pionowo). Telefon: wybór jednej roli z listy i jedna kolumna „tak / nie”. Zmienia się
   tylko sposób pokazania — wiersze, role i komórki liczy dalej W.uprawnienia z kontraktu. */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, esc } = P;

  // Wolno = ikona haczyka, tylko w swoim dziale = pół koła (gk-ikony.js); „—” zostaje kreską tabeli. Trzeci element: słowo w kolumnie na telefonie.
  const ZNAK = { tak: [P.ik('haczyk', 18), 'Wolno', 'tak'], dzial: [P.ik('pol-kola', 18), 'Tylko w swoim dziale', 'swój dział'], nie: ['—', 'Nie wolno', 'nie'] };

  let wybrana = '';   // telefon: rola pokazana w kolumnie „tak / nie” (do wylogowania; na start — rola zalogowanej osoby)

  function zaznacz(el) {
    for (const k of el.querySelectorAll('.role-tabela [data-rola]')) k.classList.toggle('wybrana', k.dataset.rola === wybrana);
    const opis = el.querySelector('#role-wybor-opis'), pole = el.querySelector('#role-wybor');
    if (pole && opis) opis.textContent = (pole.selectedOptions[0] && pole.selectedOptions[0].dataset.opis) || '';
  }

  /* Rysuje część w podanym elemencie (administracja.js: #admin-tresc). Szkielet raz na wejście w część — przerysowania po zdarzeniach
     z hali nie zabierają wyboru roli ani miejsca przewinięcia (przejście do części czyści element). */
  function rysuj(el) {
    if (!el || el.querySelector('[data-karta="role"]')) return;
    const u = W.uprawnienia(hala.kontrakt);
    const moje = new Set((hala.pracownik && hala.pracownik.role) || []);
    if (!u.role.some(r => r.kod === wybrana)) wybrana = (u.role.find(r => moje.has(r.kod)) || u.role[0] || {}).kod || '';
    const naglowek = u.role.map(r => `<th scope="col" data-rola="${esc(r.kod)}" class="${moje.has(r.kod) ? 'moja-rola' : ''}" title="${esc(r.opis)}"><span>${esc(r.nazwa)}</span></th>`).join('');
    el.innerHTML = `<div class="role-czesc" data-karta="role" id="role-tresc">
      <section class="admin-linia role-zasady"><h3>Zasady</h3><ol>${u.zasady.map(z => `<li>${esc(z).replace(/\u25D0/g, P.ik('pol-kola', 16))}</li>`).join('')}</ol></section>
      <section class="admin-linia role-opisy"><h3>Kto jest kim</h3><dl>${u.role.map(r => `<dt class="${moje.has(r.kod) ? 'moja-rola' : ''}">${esc(r.nazwa)}${moje.has(r.kod) ? ' <span class="znacznik ok">to Ty</span>' : ''}</dt><dd>${esc(r.opis)}</dd>`).join('')}</dl></section>
      <section class="admin-linia role-uprawnienia"><h3>Co wolno której roli</h3>
        <div class="role-wybor"><label>Rola <select id="role-wybor">${u.role.map(r => `<option value="${esc(r.kod)}" data-opis="${esc(r.opis)}"${r.kod === wybrana ? ' selected' : ''}>${esc(r.nazwa)}${moje.has(r.kod) ? ' (to Ty)' : ''}</option>`).join('')}</select></label>
          <p class="slaby" id="role-wybor-opis"></p></div>
        <p class="slaby role-legenda"><b>${P.ik('haczyk', 16)}</b> wolno · <b>${P.ik('pol-kola', 16)}</b> tylko w swoim dziale · <b>—</b> nie wolno. Konto Menedżera może wszystko, ale tylko on ma konfigurację i serwis.</p>
        <div class="role-tabela-opak"><table class="role-tabela"><thead><tr><th scope="col">Funkcja</th>${naglowek}</tr></thead>
        ${u.grupy.map(g => `<tbody><tr class="role-grupa"><th colspan="${u.role.length + 1}" scope="colgroup">${esc(g.nazwa)}</th></tr>
          ${g.wiersze.map(w => `<tr${w.tylkoAdmin ? ' class="tylko-admin"' : ''}><th scope="row">${esc(w.nazwa)}${w.opis ? `<span class="slaby role-opis">${esc(w.opis)}</span>` : ''}</th>
            ${u.role.map(r => { const [z, t, s] = ZNAK[w.komorki[r.kod]] || ZNAK.nie; return `<td data-rola="${esc(r.kod)}" class="rola-${esc(w.komorki[r.kod])}${moje.has(r.kod) ? ' moja-rola' : ''}" title="${esc(t)}" aria-label="${esc(r.nazwa)}: ${esc(t)}"><span class="rola-znak">${z}</span><span class="rola-slowo">${s}</span></td>`; }).join('')}</tr>`).join('')}</tbody>`).join('')}
        </table></div>
      </section></div>`;
    el.querySelector('#role-wybor').addEventListener('change', ev => { wybrana = ev.target.value; zaznacz(el); });
    zaznacz(el);
  }

  /* K-P14 (2026-12-07): „Kto jest kim” z okna osoby — małe okno z opisami ról nad otwartym formularzem (nic się w nim nie gubi).
     Te same opisy co w części „Role i uprawnienia”; pełna tabela zostaje tam. */
  function ktoJestKim() {
    const u = W.uprawnienia(hala.kontrakt);
    document.getElementById('kto-tresc').innerHTML = `<dl>${u.role.map(r => `<dt>${esc(r.nazwa)}</dt><dd>${esc(r.opis)}</dd>`).join('')}</dl>
      <p class="slaby konto-drobne">Co wolno której roli — pełna tabela: Administracja → Role i uprawnienia.</p>`;
    document.getElementById('okno-kto').showModal();
  }

  // Dawne wejście „otwórz okno ról” — dziś przejście do części Administracji (zostaje dla zgodności wywołań).
  function otworz() { if (P.widoki.administracja) P.widoki.administracja.przejdz('role'); }

  // Wiersze zależą od kontraktu (jeden na zalogowanie); po wylogowaniu wybór roli nie przechodzi na następną osobę.
  hala.na('sesja', () => { wybrana = ''; const t = document.getElementById('role-tresc'); if (t) t.remove(); const o = document.getElementById('okno-kto'); if (o && o.open) o.close(); });

  P.widoki.role = { otworz, rysuj, ktoJestKim, dostepne: () => !!(hala.pracownik && hala.pracownik.role) };
})();
