/* GK Trasy — okno „Role i uprawnienia” (2026-11-18, decyzja właściciela). Tylko odczyt; niczego nie zmienia.

   Wzór: panel/web/role.js w Panelu Zarządczym GK. Tabela przychodzi z GET /api/role (trasex.py → a_role): od wydania 6
   (właściciel 17.12: „Role — kto ma do czego dostęp”) z JEDNEGO źródła w hubie (role-macierz.json), a gdy hub milczy — z tabela_rol()
   tego programu. Obie są LICZONE z reguł, które egzekwuje serwer (progi ról przy endpointach, listy PODGLAD_*, funkcje sprzedaży).
   Komórka to plakietka (STYL-GK, kształt .plakietka): „Tak”, „Nie” albo ograniczenie słowami („Tylko własne”, „Tylko konta kierowców”).
   Nazwa roli w nagłówku to przycisk: klik pokazuje nad tabelą opis roli — kto to, co robi i w których aplikacjach GK pracuje.
   Pełna tabela: Szef Sprzedaży, Menedżer i Prezes (Ustawienia → Ludzie); każda inna rola — „Moje uprawnienia” w Moje konto, tylko
   swoja kolumna (odcina serwer). Telefon: tabela przewija się w poziomie, pierwsza kolumna (funkcja) stoi w miejscu.
   Menedżer widzi przy „Szef Sprzedaży” znacznik „Menedżer to Ty” (te same uprawnienia, inna nazwa konta — 2026-11-27). */

// Wolno = haczyk, w ograniczonym zakresie = pół koła (gk-ikony.js), jak w Panelu; „Nie” bez ikony. [ikona, słowo, opis dla czytnika]
const ZNAKI_ROLI = { tak: ['haczyk', 'Tak', 'Wolno'], czesc: ['pol-kola', 'Częściowo', 'Wolno w ograniczonym zakresie'], nie: ['', 'Nie', 'Nie wolno'] };

function plakietkaRoli(stanKomorki, uwaga) {
  const [ik, slowo] = ZNAKI_ROLI[stanKomorki] || ZNAKI_ROLI.nie;
  const napis = stanKomorki === 'czesc' && uwaga ? uwaga.charAt(0).toUpperCase() + uwaga.slice(1) : slowo;
  return `<span class="plakietka rola-plak rola-plak-${escHtml(stanKomorki in ZNAKI_ROLI ? stanKomorki : 'nie')}">${ik ? ikonka(ik, 18) : ''}${escHtml(napis)}</span>`;
}

// Opis roli (nad tabelą po kliknięciu nazwy i w „Moje uprawnienia”): kto to i co robi, a niżej aplikacje GK (z huba; bez huba — nic).
function opisRoliHtml(r, toTyHtml) {
  const apl = (r.aplikacje || []).filter(Boolean);
  return `<p class="role-moja">${escHtml(r.nazwa)}${toTyHtml || ''}<span class="slaby">${escHtml(r.opis)}</span></p>
    ${apl.length ? `<p class="role-aplikacje male">${ikonka('telefon')}Aplikacje: ${escHtml(apl.join(', '))}</p>` : ''}`;
}

async function otworzRole(wroc) {
  const d = await API.get('/api/role');
  const moja = d.moja_rola || (stan.uz && stan.uz.rola) || '';
  // Menedżer z Panelu ma w Trasach rolę `admin` (nazwa roli „Szef Sprzedaży”), ale jego KONTO nazywa się „Menedżer”
  // (`etykieta_roli`, właściciel 2026-11-19 „Rozróżnij w Trasach”). Znacznik mówi więc „Menedżer to Ty”, nie „Szef Sprzedaży to Ty”.
  const mojaEtykieta = d.moja_etykieta || (stan.uz && stan.uz.etykieta_roli) || '';
  const toTy = r => (mojaEtykieta && mojaEtykieta !== r.nazwa ? `${escHtml(mojaEtykieta)} to Ty` : 'to Ty');
  const znacznikTy = r => (r.kod === moja ? ` <span class="znacznik ok">${toTy(r)}</span>` : '');
  const wTytule = r => `${escHtml(r.nazwa)}${znacznikTy(r)}`;
  const komorka = (w, r) => {
    const stanK = w.komorki[r.kod] || 'nie';
    const uwaga = (w.uwagi || {})[r.kod];
    const opis = uwaga ? `${(ZNAKI_ROLI[stanK] || ZNAKI_ROLI.nie)[2]}: ${uwaga}` : (ZNAKI_ROLI[stanK] || ZNAKI_ROLI.nie)[2];
    return `<td class="rola-${escHtml(stanK)}${r.kod === moja ? ' moja-rola' : ''}" title="${escHtml(opis)}"
      aria-label="${escHtml(r.nazwa)}: ${escHtml(opis)}">${plakietkaRoli(stanK, uwaga)}</td>`;
  };
  // Właściciel 2026-12-09: pracownik widzi tylko SWOJE uprawnienia — serwer odcina cudze role (tylko_moja), a okno nazywa się
  // „Moje uprawnienia”. Szef Sprzedaży, Menedżer i Prezes widzą całą tabelę. Czytelność: tabela na wierzchu, „Kto jest kim” i „Zasady” zwinięte.
  const sama = !!d.tylko_moja && d.role.length === 1;
  const naglowek = r => (sama ? 'Ty'
    : `<button type="button" class="rola-przycisk" data-opis-roli="${escHtml(r.kod)}" aria-controls="role-opis-wybranej" aria-expanded="false"
        title="Kto to i co robi">${escHtml(r.nazwa)}${ikonka('info', 16, true)}</button>`);
  const tabela = d.grupy.map(g => `<tbody><tr class="role-grupa"><th colspan="${d.role.length + 1}" scope="colgroup"><span class="role-grupa-nazwa">${escHtml(g.nazwa)}</span></th></tr>
      ${g.wiersze.map(w => `<tr><th scope="row">${escHtml(w.nazwa)}</th>${d.role.map(r => komorka(w, r)).join('')}</tr>`).join('')}</tbody>`).join('');
  okno({
    tytul: sama ? 'Moje uprawnienia' : 'Role i uprawnienia',
    szerokie: !sama,
    tresc: `
      ${sama ? opisRoliHtml(d.role[0], znacznikTy(d.role[0])) : '<div class="role-opis-wybranej" id="role-opis-wybranej" aria-live="polite" hidden></div>'}
      <p class="slaby male role-legenda"><span class="plakietka rola-plak rola-plak-tak">${ikonka('haczyk', 18)}Tak</span> wolno · <span class="plakietka rola-plak rola-plak-czesc">${ikonka('pol-kola', 18)}Częściowo</span> ograniczenie napisane w komórce · ${plakietkaRoli('nie')} nie wolno${sama ? '' : ' · nazwa roli — kto to i co robi'}</p>
      <div class="tabela-przewijana role-tabela-opak"><table class="role-tabela${sama ? ' sama' : ''}">
        <thead><tr><th scope="col">Funkcja</th>${d.role.map(r => `<th scope="col" class="${r.kod === moja ? 'moja-rola' : ''}">${naglowek(r)}</th>`).join('')}</tr></thead>
        ${tabela}
      </table></div>
      ${sama ? '' : `<details class="role-zwin role-opisy"><summary>Kto jest kim (${d.role.length})</summary><dl>${d.role.map(r => `<dt class="${r.kod === moja ? 'moja-rola' : ''}">${wTytule(r)}</dt><dd>${escHtml(r.opis)}${(r.aplikacje || []).length ? `<span class="role-aplikacje-krotko"> Aplikacje: ${escHtml(r.aplikacje.join(', '))}.</span>` : ''}</dd>`).join('')}</dl></details>`}
      <details class="role-zwin role-zasady"><summary>Zasady (${d.zasady.length})</summary><ol>${d.zasady.map(z => `<li>${escHtml(z)}</li>`).join('')}</ol></details>
      <p class="slaby male">To podgląd reguł, które i tak egzekwuje serwer — tu niczego nie zmienisz.</p>`,
    // Klik w nazwę roli: opis nad tabelą; drugi klik w tę samą — chowa (jak „i” przy kafelkach).
    poOtwarciu: pole => {
      const opis = pole.querySelector('#role-opis-wybranej');
      if (!opis) return;
      pole.addEventListener('click', ev => {
        const b = ev.target.closest('[data-opis-roli]');
        if (!b) return;
        const r = d.role.find(x => x.kod === b.dataset.opisRoli);
        const juz = b.getAttribute('aria-expanded') === 'true';
        for (const x of pole.querySelectorAll('[data-opis-roli]')) x.setAttribute('aria-expanded', 'false');
        opis.hidden = juz || !r;
        if (juz || !r) return;
        b.setAttribute('aria-expanded', 'true');
        opis.innerHTML = opisRoliHtml(r, znacznikTy(r));
      });
    },
    przyciski: wroc
      ? [{ napis: 'Wróć do konta', klik: z => { z(); wroc(); } }, { napis: 'Zamknij', klik: z => z() }]
      : [{ napis: 'Zamknij', klik: z => z() }],
  });
}
