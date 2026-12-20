/* Panel Zarządczy GK — „Role i uprawnienia” (Administracja → Role i uprawnienia; administrator i kierownik zakładu — od 2026-11-17, dawniej każdy z „Więcej”).

   Właściciel 2026-10-27: „zdefiniuj, jakie dostępy i do jakich opcji mają poszczególne role, żeby trzymać ten standard.
   Niech będzie to opisane w samej aplikacji.” Tabela jest liczona z kontraktu (W.uprawnienia): role zapisane w zdarzeniach,
   słownikach i aplikacjach plus katalog funkcji stale.uprawnienia — to samo, co egzekwuje serwer. Na górze zasady standardu,
   pod nimi opis ról, a niżej funkcje w grupach: ✓ wolno, ◐ tylko w swoim dziale, — nie. Swoja rola jest podświetlona.

   K-P12 (wybór właściciela 2026-12-07): zwykła część Administracji (jak Maszyny czy Logowania), nie osobne okno — chip wyglądał jak
   pozostałe, a jako jedyny otwierał okno, w którym tabela się nie mieściła (komputer: 8 z 13 ról, telefon: jedna). Komputer: tabela na
   całą szerokość z wąskimi kolumnami (nazwy ról pionowo). Telefon: wybór jednej roli z listy i jedna kolumna „tak / nie”. Zmienia się
   tylko sposób pokazania — wiersze, role i komórki liczy dalej W.uprawnienia z kontraktu.

   Wydanie 6 (właściciel 17.12: „Role — kto ma do czego dostęp”): komórka to plakietka (kształt .plakietka) „Tak” / „Nie” / „Dział”
   (pełne „Tylko swój dział” w podpowiedzi i na telefonie); nazwa roli w nagłówku to przycisk — opis roli nad tabelą: kto to, co robi
   i w których aplikacjach GK pracuje (hub: GET /api/v1/role/macierz; bez huba — opis z kontraktu). Nad tabelą przełącznik aplikacji:
   GK Produkcja (z kontraktu, jak dotąd) oraz GK Strefa Płyt i GK Flota — ich tabele z JEDNEGO źródła w hubie (role-macierz.json,
   liczone z reguł, które egzekwują ich serwery). Widzą: Menedżer, Prezes i Kierownik zakładu; Lider UR i Kierownik KJ — same kolumny swojego działu (R7, 18.12; hub odmawia innym 403). */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, esc } = P;

  // Wolno = haczyk, tylko w swoim dziale = pół koła (gk-ikony.js), nie — bez ikony. [ikona, opis, słowo na telefonie, napis plakietki na komputerze]
  const ZNAK = { tak: [P.ik('haczyk', 16), 'Wolno', 'tak', 'Tak'], dzial: [P.ik('pol-kola', 16), 'Tylko w swoim dziale', 'swój dział', 'Dział'],
                 nie: ['', 'Nie wolno', 'nie', 'Nie'] };
  // GK Strefa Płyt i GK Flota (tabele z huba): tak / częściowo (ograniczenie słowami z serwera) / nie.
  const ZNAK_PROGRAMU = { tak: ['haczyk', 'Wolno', 'Tak'], czesc: ['pol-kola', 'Wolno w ograniczonym zakresie', 'Częściowo'], nie: ['', 'Nie wolno', 'Nie'] };

  let wybrana = '';   // telefon: rola pokazana w kolumnie „tak / nie” (do wylogowania; na start — rola zalogowanej osoby)
  let aplikacja = 'produkcja';   // przełącznik nad tabelą: produkcja | trasy | flota
  let zHuba = null;              // odpowiedź GET /api/v1/role/macierz (raz na zalogowanie); null = jeszcze nie ma albo hub odmówił

  /* R7 (właściciel 18.12): Lider Utrzymania Ruchu i Kierownik Kontroli Jakości widzą tylko kolumny swojego działu (siebie i swoich
     pracowników), bez przełącznika aplikacji; hub oddaje im tylko opisy tych ról (GET /api/v1/role/macierz → `dzial`). */
  /* Noc 19/20.12: także Lider Magazynu (hub: ROLE_MACIERZY_DZIALU; zgodność pilnuje t_role_macierz). */
  const ROLE_DZIALU = { kierownik_ur: ['kierownik_ur', 'mechanik'], kierownik_kj: ['kierownik_kj', 'kontroler'], kierownik_mag: ['kierownik_mag', 'pracownik_mag'] };
  const PELNA_TABELA = ['admin', 'prezes', 'kierownik'];
  function kolumnyDzialu(moje) {
    if (PELNA_TABELA.some(r => moje.has(r))) return null;
    const kody = new Set();
    for (const r of moje) for (const k of (ROLE_DZIALU[r] || [])) kody.add(k);
    return kody.size ? kody : null;
  }

  const wielka = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const plakietka = (klasa, ikona, napis) => `<span class="plakietka rola-plak rola-plak-${klasa}">${ikona}${napis}</span>`;

  // Opis roli nad tabelą: nazwa, „to Ty”, jedno zdanie i aplikacje GK (z huba; bez huba — bez aplikacji).
  function opisRoli(r, mojaTo) {
    const apl = (r.aplikacje || []).filter(Boolean);
    return `<p class="role-opis-nazwa"><b>${esc(r.nazwa)}</b>${mojaTo ? ' <span class="znacznik ok">to Ty</span>' : ''}</p>
      ${r.opis ? `<p class="slaby role-opis-zdanie">${esc(r.opis)}</p>` : ''}
      ${apl.length ? `<p class="role-opis-apl">${P.ik('telefon', 16)}Aplikacje: ${esc(apl.join(', '))}</p>` : ''}`;
  }

  // Przycisk nazwy roli w nagłówku: klik → opis nad tabelą (drugi klik w tę samą — chowa).
  // Audyt 0529 (telefon 375): gdy widać listę „Rola” (telefon, tabela GK Produkcja), opis roli ma jedno miejsce — pod listą. Klik w nazwę
  // roli wybiera ją na liście (ta sama kolumna i opis), zamiast drugiego opisu nad tabelą obok opisu roli z listy.
  const widacListe = el => { const w = el.querySelector('.role-wybor'); try { return !!w && getComputedStyle(w).display !== 'none'; } catch (e) { return false; } };
  function podepnijOpisy(el, szukaj) {
    const pole = el.querySelector('#role-opis-wybranej');
    el.querySelector('.role-tabela-opak').addEventListener('click', ev => {
      const b = ev.target.closest('[data-opis-roli]');
      if (!b || !pole) return;
      const lista = el.querySelector('#role-wybor');
      if (lista && widacListe(el) && [...lista.options].some(o => o.value === b.dataset.opisRoli)) {
        pole.hidden = true;
        lista.value = wybrana = b.dataset.opisRoli;
        zaznacz(el);
        return;
      }
      const juz = b.getAttribute('aria-expanded') === 'true';
      for (const x of el.querySelectorAll('[data-opis-roli]')) x.setAttribute('aria-expanded', 'false');
      const r = juz ? null : szukaj(b.dataset.opisRoli);
      pole.hidden = !r;
      if (!r) return;
      b.setAttribute('aria-expanded', 'true');
      pole.innerHTML = opisRoli(r.rola, r.moja);
    });
  }

  // Opis roli produkcji: z huba (z aplikacjami), a gdy go nie ma — z kontraktu.
  const rolaHuba = (kod, zapas) => Object.assign({}, zapas, ((zHuba && zHuba.role) || []).find(x => x.kod === kod) || {});

  function przelacznikAplikacji() {
    const programy = ((zHuba && zHuba.aplikacje) || []).filter(a => a && a.macierz && a.macierz.role);
    if (!programy.length) return '';
    const poz = [{ kod: 'produkcja', nazwa: 'GK Produkcja' }].concat(programy.map(a => ({ kod: a.kod, nazwa: a.nazwa })));
    return `<div class="chipy role-aplikacje-wybor" role="group" aria-label="Aplikacja">${poz.map(a =>
      `<button type="button" class="chip" data-aplikacja-rol="${esc(a.kod)}" aria-pressed="${a.kod === aplikacja}">${esc(a.nazwa)}</button>`).join('')}</div>`;
  }

  /* Tabela GK Strefa Płyt / GK Flota z huba (tylko odczyt): wiersze = funkcje programu, kolumny = jego role; komórka — plakietka
     z ograniczeniem słowami („Tylko własne”). Telefon: tabela przewija się w poziomie, kolumna „Funkcja” stoi w miejscu. */
  function rysujProgram(el, a) {
    const m = a.macierz;
    const kom = (w, r) => {
      const k = (w.komorki || {})[r.kod] || 'nie', uw = (w.uwagi || {})[r.kod];
      const [ik, opis, slowo] = ZNAK_PROGRAMU[k] || ZNAK_PROGRAMU.nie;
      const napis = k === 'czesc' && uw ? wielka(uw) : slowo;
      return `<td class="rola-${esc(k)}" title="${esc(r.nazwa)}: ${esc(uw ? `${opis}: ${uw}` : opis)}">${plakietka(esc(k), ik ? P.ik(ik, 16) : '', esc(napis))}</td>`;
    };
    el.querySelector('#role-tabela-miejsce').innerHTML = `
      <p class="slaby role-legenda role-legenda-prog">${plakietka('tak', P.ik('haczyk', 16), 'Tak')} wolno · ${plakietka('czesc', P.ik('pol-kola', 16), 'Częściowo')} ograniczenie napisane w komórce · ${plakietka('nie', '', 'Nie')} nie wolno · nazwa roli — kto to i co robi</p>
      <div class="role-tabela-opak role-tabela-programu"><table class="role-tabela role-tabela-prog">
        <thead><tr><th scope="col" class="role-funkcja">Funkcja</th>${m.role.map(r => `<th scope="col"><button type="button" class="rola-przycisk" data-opis-roli="${esc(r.kod)}" aria-expanded="false" aria-controls="role-opis-wybranej" title="Kto to i co robi">${esc(r.nazwa)}</button></th>`).join('')}</tr></thead>
        ${(m.grupy || []).map(g => `<tbody><tr class="role-grupa"><th colspan="${m.role.length + 1}" scope="colgroup">${esc(g.nazwa)}</th></tr>
          ${g.wiersze.map(w => `<tr><th scope="row">${esc(w.nazwa)}</th>${m.role.map(r => kom(w, r)).join('')}</tr>`).join('')}</tbody>`).join('')}
      </table></div>
      ${(m.zasady || []).length ? `<details class="wiecej-opcji role-zasady"><summary>Zasady ${esc(a.nazwa)} (${m.zasady.length})</summary><ol>${m.zasady.map(z => `<li>${esc(z)}</li>`).join('')}</ol></details>` : ''}`;
    podepnijOpisy(el, kod => { const r = m.role.find(x => x.kod === kod); return r ? { rola: r, moja: false } : null; });
  }

  function zaznacz(el) {
    for (const k of el.querySelectorAll('.role-tabela [data-rola]')) k.classList.toggle('wybrana', k.dataset.rola === wybrana);
    const opis = el.querySelector('#role-wybor-opis'), pole = el.querySelector('#role-wybor');
    if (pole && opis) opis.textContent = (pole.selectedOptions[0] && pole.selectedOptions[0].dataset.opis) || '';
  }

  /* Rysuje część w podanym elemencie (administracja.js: #admin-tresc). Szkielet raz na wejście w część — przerysowania po zdarzeniach
     z hali nie zabierają wyboru roli ani miejsca przewinięcia (przejście do części czyści element).

     Czytelność (właściciel 2026-12-09: „Role i uprawnienia są nieczytelne”; wybrał „tabela, ale czytelniejsza”): tabela jest na
     wierzchu, zaraz pod jednym zdaniem legendy. Kolumny idą działami (W.roleWDzialach: Zarząd, Produkcja, Utrzymanie Ruchu, Kontrola
     Jakości, Magazyn, Inne) — nad nimi nazwa działu, w kolumnie krótka nazwa poziomo („Lider”, „Pracownik”), pełna w podpowiedzi;
     zamiast 14 nazw obróconych pionowo. Opisy funkcji pod nazwą wiersza schowane (przełącznik „Opisy funkcji”), „Kto jest kim” i
     „Zasady” zwinięte pod tabelą. Najechanie na komórkę podświetla jej wiersz i kolumnę. Wiersze, role i komórki — bez zmian (W.uprawnienia). */
  function rysuj(el) {
    if (!el || el.querySelector('[data-karta="role"]')) return;
    const u = W.uprawnienia(hala.kontrakt);
    const moje = new Set((hala.pracownik && hala.pracownik.role) || []);
    const tylkoDzial = kolumnyDzialu(moje);
    if (tylkoDzial) aplikacja = 'produkcja';
    const dzialy = W.roleWDzialach(tylkoDzial ? u.role.filter(r => tylkoDzial.has(r.kod)) : u.role);
    const role = [].concat(...dzialy.map(d => d.role));
    if (!role.some(r => r.kod === wybrana)) wybrana = (role.find(r => moje.has(r.kod)) || role[0] || {}).kod || '';
    const poczatek = new Set(dzialy.map(d => d.role[0].kod));       // pierwsza kolumna działu — kreska oddzielająca dział
    const kl = (r, ...inne) => [...inne, poczatek.has(r.kod) ? 'dzial-start' : '', moje.has(r.kod) ? 'moja-rola' : ''].filter(Boolean).join(' ');
    const naglowekDzialow = `<tr class="role-dzialy"><td class="role-rog"></td>${dzialy.map(d =>
      `<th scope="colgroup" colspan="${d.role.length}" class="dzial-start">${esc(d.nazwa)}</th>`).join('')}</tr>`;
    const naglowekRol = `<tr class="role-nazwy"><th scope="col" class="role-funkcja">Funkcja</th>${role.map(r =>
      `<th scope="col" data-rola="${esc(r.kod)}" class="${kl(r)}"><button type="button" class="rola-przycisk" data-opis-roli="${esc(r.kod)}" aria-expanded="false" aria-controls="role-opis-wybranej" title="${esc(r.nazwa)} — kto to i co robi"><span class="rola-krotka">${esc(r.krotka)}</span><span class="rola-pelna">${esc(r.nazwa)}</span></button></th>`).join('')}</tr>`;
    const opcje = dzialy.map(d => `<optgroup label="${esc(d.nazwa)}">${d.role.map(r =>
      `<option value="${esc(r.kod)}" data-opis="${esc(r.opis)}"${r.kod === wybrana ? ' selected' : ''}>${esc(r.nazwa)}${moje.has(r.kod) ? ' (to Ty)' : ''}</option>`).join('')}</optgroup>`).join('');
    // Przegląd 18.12 #10: tabela jednego działu (Lider UR, Kierownik KJ — 2 kolumny) nie potrzebuje całej szerokości — klasa
    // `role-dzialu` (panel.css): tabela na swoją szerokość zamiast min. 1000 px, a spis części Ustawień zostaje z podpisami.
    const widokUst = document.getElementById('administracja');
    if (widokUst) widokUst.classList.toggle('role-dzialu', !!tylkoDzial);
    el.innerHTML = `<div class="role-czesc${tylkoDzial ? ' role-czesc-dzialu' : ''}" data-karta="role" id="role-tresc">
      <section class="admin-linia admin-karta role-uprawnienia"><h3>${tylkoDzial ? 'Co wolno w Twoim dziale' : 'Co wolno której roli'}</h3>
        <div id="role-aplikacje-miejsce">${tylkoDzial ? '' : przelacznikAplikacji()}</div>
        <div class="role-opis-wybranej" id="role-opis-wybranej" aria-live="polite" hidden></div>
        <div id="role-tabela-miejsce">
        <div class="role-wybor"><label>Rola <select id="role-wybor">${opcje}</select></label>
          <p class="slaby" id="role-wybor-opis"></p></div>
        <div class="role-pasek"><p class="slaby role-legenda">${plakietka('tak', P.ik('haczyk', 16), 'Tak')} wolno · ${plakietka('dzial', P.ik('pol-kola', 16), 'Dział')} tylko w swoim dziale · ${plakietka('nie', '', 'Nie')} nie wolno · nazwa roli — kto to i co robi</p>
          <label class="zaznacz role-opisy-przelacznik"><input type="checkbox" id="role-opisy-funkcji"> Opisy funkcji</label></div>
        <div class="role-tabela-opak"><table class="role-tabela"><colgroup><col class="kol-funkcja">${role.map(() => '<col class="kol-rola">').join('')}</colgroup><thead>${naglowekDzialow}${naglowekRol}</thead>
        ${u.grupy.map(g => `<tbody><tr class="role-grupa"><th colspan="${role.length + 1}" scope="colgroup">${esc(g.nazwa)}</th></tr>
          ${g.wiersze.map(w => `<tr${w.tylkoAdmin ? ' class="tylko-admin"' : ''}><th scope="row">${esc(w.nazwa)}${w.opis ? `<span class="slaby role-opis">${esc(w.opis)}</span>` : ''}</th>
            ${role.map(r => { const k = ZNAK[w.komorki[r.kod]] ? w.komorki[r.kod] : 'nie'; const [z, t, s, n] = ZNAK[k]; return `<td data-rola="${esc(r.kod)}" class="${kl(r, `rola-${esc(k)}`)}" title="${esc(r.nazwa)}: ${esc(t)}${w.opis ? ` — ${esc(w.opis)}` : ''}" aria-label="${esc(r.nazwa)}: ${esc(t)}"><span class="plakietka rola-plak rola-plak-${esc(k)}"><span class="rola-znak">${z}</span><span class="rola-krotkie">${n}</span><span class="rola-slowo">${s}</span></span></td>`; }).join('')}</tr>`).join('')}</tbody>`).join('')}
        </table></div>
        <p class="slaby konto-drobne">Konto Menedżera może wszystko, ale tylko ono ma konfigurację i serwis (wiersze na czerwono).</p>
        </div>
      </section>
      <details class="admin-linia admin-karta wiecej-opcji role-opisy"><summary>Kto jest kim (${role.length})</summary><dl>${role.map(r => `<dt class="${moje.has(r.kod) ? 'moja-rola' : ''}">${esc(r.nazwa)}${moje.has(r.kod) ? ' <span class="znacznik ok">to Ty</span>' : ''}</dt><dd>${esc(r.opis)}</dd>`).join('')}</dl></details>
      <details class="admin-linia admin-karta wiecej-opcji role-zasady"><summary>Zasady (${u.zasady.length})</summary><ol>${u.zasady.map(z => `<li>${esc(z).replace(/\u25D0/g, P.ik('pol-kola', 16))}</li>`).join('')}</ol></details>
    </div>`;
    el.querySelector('#role-wybor').addEventListener('change', ev => {
      wybrana = ev.target.value;
      const pole = el.querySelector('#role-opis-wybranej');
      if (pole) pole.hidden = true;                      // jeden opis: ten pod listą (audyt 0529)
      for (const x of el.querySelectorAll('[data-opis-roli]')) x.setAttribute('aria-expanded', 'false');
      zaznacz(el);
    });
    podepnijOpisy(el, kod => { const r = role.find(x => x.kod === kod); return r ? { rola: rolaHuba(kod, r), moja: moje.has(kod) } : null; });
    // Przełącznik aplikacji (gdy hub dał tabele GK Strefa Płyt i GK Flota). GK Produkcja — tabela jak wyżej (szkielet rysowany na nowo).
    const przelacz = () => {
      const m = el.querySelector('#role-aplikacje-miejsce');
      if (!m || tylkoDzial) return;
      m.innerHTML = przelacznikAplikacji();
      for (const b of m.querySelectorAll('[data-aplikacja-rol]')) b.addEventListener('click', () => {
        if (b.dataset.aplikacjaRol === aplikacja) return;
        aplikacja = b.dataset.aplikacjaRol;
        const t = el.querySelector('[data-karta="role"]');
        if (t) t.remove();
        rysuj(el);
      });
    };
    przelacz();
    if (!zHuba && typeof hala.macierzRol === 'function') {
      hala.macierzRol().then(d => { zHuba = d && d.wersja ? d : null; if (zHuba && el.querySelector('[data-karta="role"]')) przelacz(); }).catch(() => {});
    }
    const prog = ((zHuba && zHuba.aplikacje) || []).find(a => a.kod === aplikacja && a.macierz && a.macierz.role);
    if (aplikacja !== 'produkcja' && prog) {
      for (const d of el.querySelectorAll('.role-czesc > details')) d.remove();   // „Kto jest kim” i „Zasady” produkcji — program ma własne
      rysujProgram(el, prog);
      return;
    }
    if (aplikacja !== 'produkcja') aplikacja = 'produkcja';
    el.querySelector('#role-opisy-funkcji').addEventListener('change', ev => el.querySelector('.role-tabela-opak').classList.toggle('z-opisami', ev.target.checked));
    // Krzyż wiersz × kolumna pod kursorem (komputer): łatwiej trafić wzrokiem w komórkę 14 kolumn dalej.
    const tab = el.querySelector('.role-tabela');
    let wskazana = '';
    const wskaz = kod => {
      if (kod === wskazana) return;
      wskazana = kod;
      for (const k of tab.querySelectorAll('[data-rola]')) k.classList.toggle('kolumna-wskazana', !!kod && k.dataset.rola === kod);
    };
    tab.addEventListener('mouseover', ev => { const k = ev.target.closest('[data-rola]'); wskaz(k ? k.dataset.rola : ''); });
    tab.addEventListener('mouseleave', () => wskaz(''));
    zaznacz(el);
  }

  /* K-P14 (2026-12-07): „Kto jest kim” z okna osoby — małe okno z opisami ról nad otwartym formularzem (nic się w nim nie gubi).
     Te same opisy co w części „Role i uprawnienia”; pełna tabela zostaje tam. */
  function ktoJestKim() {
    const u = W.uprawnienia(hala.kontrakt);
    document.getElementById('kto-tresc').innerHTML = `<dl>${u.role.map(r => `<dt>${esc(r.nazwa)}</dt><dd>${esc(r.opis)}</dd>`).join('')}</dl>
      <p class="slaby konto-drobne">Co wolno której roli — pełna tabela: ${P.sciezka('Ustawienia → Role i uprawnienia')}.</p>`;
    document.getElementById('okno-kto').showModal();
  }

  // Dawne wejście „otwórz okno ról” — dziś przejście do części Administracji (zostaje dla zgodności wywołań).
  function otworz() { if (P.widoki.administracja) P.widoki.administracja.przejdz('role'); }

  // Wiersze zależą od kontraktu (jeden na zalogowanie); po wylogowaniu wybór roli nie przechodzi na następną osobę.
  hala.na('sesja', () => { wybrana = ''; aplikacja = 'produkcja'; zHuba = null; const t = document.getElementById('role-tresc'); if (t) t.remove(); const o = document.getElementById('okno-kto'); if (o && o.open) o.close(); });

  P.widoki.role = { otworz, rysuj, ktoJestKim, dostepne: () => !!(hala.pracownik && hala.pracownik.role) };
})();
