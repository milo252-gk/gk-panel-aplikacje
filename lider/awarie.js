/* Awarie: zgłoszenie do UR, status naprawy na żywo, potwierdzenie wznowienia pracy.

   Zgłoszenie to ekran awaryjny: maszyna → priorytet → Wyślij, czyli trzy dotknięcia; notatka i zdjęcie
   są nieobowiązkowe (D47) — pomagają mechanikowi, ale ich brak nie może opóźnić zgłoszenia. Czas zdarzenia = chwila dotknięcia „Wyślij” na telefonie,
   więc przestój liczy się od zgłoszenia, nawet gdy sieć wróci dopiero po 20 minutach (D7). */

(function () {
  'use strict';

  const L = window.Lider, hala = L.hala, W = L.W, esc = L.esc;
  const statusy = new Map();          // id -> status (do komunikatów o zmianie statusu)

  // Słownik kolorów GK (16.12): przyjęta = w toku (niebieski), czeka na potwierdzenie = żółty, zamknięta = zielony.
  const KLASA_STATUSU = { zgloszona: 'alarm', przyjeta: 'info', w_trakcie: 'info', wstrzymana: 'neutral',
                          oczekuje_potwierdzenia: 'uwaga', zamknieta: 'ok', anulowana: 'neutral' };
  const KLASA_PRIORYTETU = { zatrzymanie: 'alarm', ograniczenie: 'uwaga', drobna: 'neutral' };

  const stale = () => (hala.kontrakt && hala.kontrakt.stale) || {};
  // Jedna linia (D51): po naprawie rusza maszyna, nie „linia” (W.coStoi); Magazyn: „wózek ruszył”. 21.12: teksty potwierdzenia zależą
  // od tego, czy awaria zatrzymała linię (W.potwierdzenieNaprawy) — przy ograniczeniu i drobnej usterce „potwierdź naprawę”.
  const teksty = zatrzymuje => W.potwierdzenieNaprawy(zatrzymuje, hala.slowniki, L.magazyn());

  // Magazyn (2026-11-26) zgłasza awarie wózków widłowych: „linia” to dział (W.LINIA_AWARII_MAGAZYNU), nie linia produkcji.
  const linia = () => L.magazyn() ? W.LINIA_AWARII_MAGAZYNU : L.linia();

  function wiersze(filtr) {
    return W.awarie(hala.obiekty('awaria', filtr), {
      linia: linia(), magazyn: L.magazyn(), kierownikMag: ((hala.pracownik || {}).role || []).includes('kierownik_mag'), ja: hala.pracownik && hala.pracownik.id, admin: ((hala.pracownik || {}).role || []).includes('admin'),
      kierownik: ((hala.pracownik || {}).role || []).includes('kierownik'),
      teraz: hala.teraz(),
      slowniki: hala.slowniki, pracownicy: hala.pracownicy, stale: stale() });
  }

  // ------------------------------------------------------------ zgłoszenie

  const pusteZgloszenie = () => ({ maszyna: '', priorytet: '', opis: '', zdjecia: [] });

  /* Jeden formularz zgłoszenia w dwóch miejscach (UI etap 2, „jedna AWARIA”): na górze ekranu Awaria — od razu, bez
     otwierania okna — i w oknie z zasłony alertu jakości (zasłona przykrywa ekrany, a maszyna nie czeka). Oba miejsca
     piszą w ten sam brudnopis (klucz ze zmianą), więc zaczęte w jednym da się dokończyć w drugim.
     o = { kontener, f, linia, wOknie, poWyslaniu(tekst) }. Zwraca odswiez() — pytanie o duplikat po nowym zdarzeniu
     (ktoś inny zgłosił tę maszynę, kiedy lider wypełniał formularz). */
  function zbudujFormularz({ kontener, f, linia, wOknie, poWyslaniu }) {
    const d = f.dane;
    const mag = L.magazyn();
    const maszyny = mag ? W.wozkiMagazynu(hala.slowniki) : W.maszynyLinii(hala.slowniki, linia);
    // Magazyn bez listy wózków w słowniku (dopisze ją właściciel w Administracji): pole „Który wózek?” zamiast kafelków.
    const wozekTekstem = mag && !maszyny.length;
    const prio = (stale().priorytety || []).slice().sort((a, b) => (a.kolejnosc || 9) - (b.kolejnosc || 9));
    kontener.innerHTML = `<form class="formularz awaria-form" novalidate>
        <h3>1. ${mag ? 'Wózek' : 'Maszyna'}</h3>
        ${wozekTekstem ? `<input type="text" name="maszyna" class="pole-wozka" maxlength="60" autocomplete="off" placeholder="Który wózek? (numer albo nazwa)" aria-label="Który wózek?">`
        : `<div class="siatka-wyboru" data-grupa="maszyna">
          ${maszyny.map(m => { const k = W.kafelekMaszyny(m);   // nazwa duża, kod mały (UI etap 3)
            return `<button type="button" data-wartosc="${esc(m.kod)}"><b>${esc(k.duzy)}</b>${k.maly ? `<span>${esc(k.maly)}</span>` : ''}</button>`; }).join('')}
          ${mag ? '' : `<button type="button" class="skan wlasny-skan" data-skanuj>${window.Lider.ik('skan', 18)}Skanuj QR maszyny</button>`}
        </div>`}
        <div class="wybrana-inna slaby" hidden></div>
        <div class="ostrzezenie duplikat" hidden><p></p>
          <div class="przyciski-rzad"><button type="button" class="glowny" data-dopisz>Dodaj do tej awarii</button>
            <button type="button" data-nowa>Zgłoś osobną</button></div></div>
        <h3>2. Priorytet</h3>
        <div class="siatka-wyboru priorytety" data-grupa="priorytet">
          ${prio.map(p => `<button type="button" class="prio-${esc(KLASA_PRIORYTETU[p.kod] || 'neutral')}" data-wartosc="${esc(p.kod)}">${esc(W.nazwaPriorytetu(p, hala.slowniki, mag))}</button>`).join('')}
        </div>
        <h3>3. Notatka i zdjęcie <span class="slaby">(nieobowiązkowe)</span></h3>
        <textarea name="opis" rows="3" maxlength="2000" placeholder="Co się dzieje? (np. dźwięk, błąd na panelu)" aria-label="Notatka — co się dzieje"></textarea>
        <div class="pole-zdjec"></div>
        <ul class="bledy" hidden></ul>
        <div class="hala-przyciski-formularza">
          ${wOknie ? '' : '<button type="button" class="duzy wyczysc" data-wyczysc hidden>Wyczyść</button>'}
          <button type="submit" class="alarm szeroki duzy">${window.GKIkony ? `<span class="hala-ikona" aria-hidden="true">${window.GKIkony.html('haczyk', 16)}</span>` : ''}Wyślij zgłoszenie</button>
        </div>
      </form>`;
    const form = kontener.querySelector('form');
    f.powiaz(form);
    // Etap 3 / 6b: maszyna z otwartą awarią — podpowiedź „Dodać do niej?” (nowaDla = maszyna, dla której
    // lider świadomie wybrał „Zgłoś osobną”; zmiana maszyny pyta od nowa). Offline lista awarii jest pusta albo stara — wtedy zwykłe zgłoszenie.
    let nowaDla = null;
    const duplikat = () => W.aktywnaAwariaMaszyny(hala.obiekty('awaria'), d.maszyna);
    function pokazDuplikat() {
      const a = duplikat(), box = form.querySelector('.duplikat');
      box.hidden = !a || nowaDla === d.maszyna;
      if (a) {
        box.querySelector('p').textContent = W.pytanieODuplikat(a, { slowniki: hala.slowniki, pracownicy: hala.pracownicy, mozeDopisac: true });
      }
    }
    // „Wyczyść” tylko na ekranie: okna nie ma czym zamknąć, a przypadkiem dotknięta maszyna zostawałaby wybrana do końca zmiany.
    const wyczysc = form.querySelector('[data-wyczysc]');
    const pokazWyczysc = () => { if (wyczysc) wyczysc.hidden = !W.zgloszenieZaczete(d); };
    form.addEventListener('input', pokazWyczysc);
    if (wyczysc) wyczysc.addEventListener('click', async () => { await f.usun(); poWyslaniu(null); });
    form.querySelector('[data-nowa]').addEventListener('click', () => { nowaDla = d.maszyna; pokazDuplikat(); });
    form.querySelector('[data-dopisz]').addEventListener('click', async () => {
      const a = duplikat();
      if (!a) { pokazDuplikat(); return; }
      // Opis i zdjęcia trafiają do zgłoszonej awarii jako notatka dla UR (awaria.komentarz) — bez drugiego licznika przestoju.
      const zd = await L.zapisz('awaria.komentarz', a.id, L.bezPustych({
        tekst: (d.opis || '').trim() || 'Ponowne zgłoszenie z linii — maszyna dalej nie działa.', zdjecia: d.zdjecia }));
      if (!zd) return;
      await f.usun();
      poWyslaniu(`Dodane do otwartej awarii${a.numer ? ' ' + a.numer : ''}`);
    });
    function zaznacz() {
      for (const g of form.querySelectorAll('[data-grupa]')) {
        for (const b of g.querySelectorAll('[data-wartosc]')) b.classList.toggle('wybrany', d[g.dataset.grupa] === b.dataset.wartosc);
      }
      const inna = !mag && d.maszyna && !maszyny.some(m => m.kod === d.maszyna);
      const w = form.querySelector('.wybrana-inna');
      w.hidden = !inna;
      if (inna) {
        const m = (hala.slowniki.maszyny || {})[d.maszyna] || {};
        w.textContent = `Wybrana: ${d.maszyna} ${m.nazwa || ''}${m.linia && m.linia !== linia ? ` (linia ${m.linia})` : ''}`;
      }
      pokazDuplikat();
      pokazWyczysc();
    }
    for (const g of form.querySelectorAll('[data-grupa]')) {
      g.addEventListener('click', ev => {
        const b = ev.target.closest('[data-wartosc]');
        if (!b) return;
        d[g.dataset.grupa] = b.dataset.wartosc;
        f.zmieniono();
        zaznacz();
        // W oknie od razu do notatki; na ekranie nie — klawiatura zasłoniłaby „Wyślij zgłoszenie”, a notatka jest nieobowiązkowa.
        if (g.dataset.grupa === 'priorytet' && wOknie) form.opis.focus();
      });
    }
    const przyciskSkanu = form.querySelector('[data-skanuj]');
    if (wozekTekstem) form.querySelector('[name=maszyna]').addEventListener('input', () => { pokazDuplikat(); pokazWyczysc(); });
    if (przyciskSkanu) przyciskSkanu.addEventListener('click', async () => {
      // Wpisany „WT-01” = skan HALA:M:WT-01; zły kod — skaner zostaje otwarty z błędem (L.skanujKod).
      const skan = await L.skanujKod({ tytul: 'Zeskanuj maszynę' }, t => {
        const kod = Hala.odczytajKod(t, hala.slowniki);
        return kod.rodzaj === 'maszyny' && kod.wpis ? { ok: true, maszyna: kod.kod }
          : { ok: false, powod: 'To nie jest kod maszyny. Zeskanuj naklejkę HALA:M na maszynie, wpisz jej kod albo wybierz ją z listy.' };
      });
      if (!skan) return;
      d.maszyna = skan.maszyna;
      f.zmieniono();
      zaznacz();
    });
    L.poleZdjec(form.querySelector('.pole-zdjec'), d.zdjecia, () => { f.zmieniono(); pokazWyczysc(); }, { maks: 4 });
    zaznacz();
    form.addEventListener('submit', W.przyWysylce(async ev => {
      ev.preventDefault();
      if (wozekTekstem) d.maszyna = String(d.maszyna || '').trim();
      const bledy = W.sprawdzAwarie(d, stale(), mag);
      const ul = form.querySelector('.bledy');
      ul.hidden = !bledy.length;
      ul.innerHTML = bledy.map(b => `<li>${esc(b)}</li>`).join('');
      if (bledy.length) return;
      if (duplikat() && nowaDla !== d.maszyna) {
        pokazDuplikat();
        ul.hidden = false;
        ul.innerHTML = `<li>${esc('Wybierz: „Dodaj do tej awarii” albo „Zgłoś osobną”.')}</li>`;
        return;
      }
      const m = (hala.slowniki.maszyny || {})[d.maszyna] || {};
      const id = hala.nowyId();
      const zd = await L.zapisz('awaria.zgloszona', id, L.bezPustych({
        linia: mag ? W.LINIA_AWARII_MAGAZYNU : m.linia || linia, dzial: mag ? W.LINIA_AWARII_MAGAZYNU : '', maszyna: d.maszyna, stanowisko: mag ? '' : m.stanowisko || '',
        opis: d.opis.trim(), priorytet: d.priorytet, zdjecia: d.zdjecia }));
      if (!zd) return;
      await f.usun();
      poWyslaniu('Awaria zgłoszona do UR');
    }));
    return { odswiez: pokazDuplikat };
  }

  /* Okno zgłoszenia — z zasłony alertu jakości (jakosc.js) i po przeładowaniu karty z otwartym oknem (L.oknaPoStarcie). */
  async function zglos(parametry) {
    const linia = L.magazyn() ? W.LINIA_AWARII_MAGAZYNU : L.linia();
    // Brudnopis na tę zmianę (audyt 2026-10-12): okno zamknięte przyciskiem zamknij zostawia brudnopis, a z kluczem samej linii AWARIA
    // otwierała się po dniach z dawną maszyną, priorytetem i notatką. Zmiana zapamiętana w parametrach okna — po
    // przeładowaniu karty tuż po 14:00 brudnopis zmiany I dalej się znajdzie.
    const p = Object.assign({}, parametry || {});
    if (p.zmianaId === undefined) p.zmianaId = (hala.zmianaTeraz() || {}).id || '';
    const klucz = W.kluczBrudnopisu('awaria', linia, p.zmianaId);
    const f = await L.formularz(klucz, pusteZgloszenie());
    L.okno({
      tytul: 'Zgłoś awarię', klucz: 'awaria', parametry: p,
      poOtwarciu: el => zbudujFormularz({ kontener: el, f, linia, wOknie: true, poWyslaniu: tekst => {
        L.zamknijOkno();
        if (tekst) L.poZapisie(tekst);
        L.pokazEkran('awarie');
      } }),
      // Ten sam brudnopis ma formularz na ekranie Awaria — po oknie budujemy go od nowa z tego, co zostało.
      przyZamknieciu: () => { naEkranie = null; L.narysuj(); },
    });
  }
  L.zglosAwarie = zglos;
  L.oknaPoStarcie.awaria = zglos;

  /* Formularz na ekranie Awaria. Ekran przerysowuje się co 20 s i po każdym zdarzeniu — formularz budujemy od nowa
     tylko wtedy, gdy każe W.przebudowacZgloszenie (pierwszy raz, inna linia, nowa zmiana przy pustym formularzu);
     inaczej tylko odświeżamy pytanie o duplikat. naEkranie = { linia, zmianaId, dane, odswiez, miejsce }. */
  let naEkranie = null, budowa = 0;
  /* H-23 (decyzja właściciela 2026-12-12): formularz jest zwinięty pod jednym czerwonym przyciskiem „Zgłoś awarię”, a lista aktywnych awarii
     stoi zaraz pod nim — lider widzi od razu, co stoi i co czeka na jego „ruszyła”. rozwiniete = wybór lidera (null = bez wyboru:
     rozwinięte tylko przy zaczętym zgłoszeniu — W.zgloszenieRozwiniete). Po wysłaniu i po „Wyczyść” wraca do null (zwinięte). */
  let rozwiniete = null;
  function pokazZgloszenie(el) {
    const sekcja = el.querySelector('.zgloszenie-awarii'), pasek = el.querySelector('.zglos-pasek');
    if (!sekcja || !pasek) return;
    const dane = naEkranie && naEkranie.dane;
    const otwarte = W.zgloszenieRozwiniete(rozwiniete, dane);
    sekcja.hidden = !otwarte;
    pasek.hidden = otwarte;
    const b = pasek.querySelector('[data-zglos]');
    b.setAttribute('aria-expanded', String(otwarte));
    b.querySelector('[data-napis]').textContent = W.napisZgloszenia(dane);
  }
  function rysujZgloszenie(miejsce) {
    const linia = L.magazyn() ? W.LINIA_AWARII_MAGAZYNU : L.linia(), zmianaId = (hala.zmianaTeraz() || {}).id || '';
    if (naEkranie && naEkranie.miejsce === miejsce && !W.przebudowacZgloszenie(naEkranie, linia, zmianaId)) {
      if (naEkranie.odswiez) naEkranie.odswiez();
      return;
    }
    const nr = ++budowa;
    const stan = naEkranie = { linia, zmianaId, dane: null, odswiez: null, miejsce };
    L.formularz(W.kluczBrudnopisu('awaria', linia, zmianaId), pusteZgloszenie()).then(f => {
      if (nr !== budowa) return;                  // w międzyczasie zbudowany od nowa (np. zmiana linii)
      stan.dane = f.dane;
      pokazZgloszenie(L.$('ekran-awarie'));       // wczytany brudnopis z zaczętym zgłoszeniem rozwija formularz
      stan.odswiez = zbudujFormularz({ kontener: miejsce, f, linia, wOknie: false, poWyslaniu: tekst => {
        naEkranie = null;                         // pusty formularz na następne zgłoszenie
        rozwiniete = null;                        // … i znów zwinięty pod przyciskiem
        L.narysuj();
        if (!tekst) return;                       // „Wyczyść”
        L.poZapisie(tekst);
        // Nowa awaria jest na liście pod przyciskiem — wracamy na górę ekranu, żeby lider widział jej status („Zgłoszona”, mechanik).
        setTimeout(() => { const h = L.$('ekran-awarie'); if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 80);
      } }).odswiez;
    });
  }

  // ------------------------------------------------------------ potwierdzenie / odrzucenie / anulowanie

  function potwierdz(id) {
    const a = hala.obiekt('awaria', id);
    if (!a) return;
    const w = wiersze(x => x.id === id)[0];
    if (!w) return;                    // test 19.12: awaria spoza bieżącej listy (zmiana linii w trakcie) — bez TypeError
    L.okno({
      tytul: teksty(w.zatrzymuje).pytanie,
      html: `<div class="karta-awarii">
          <div><b>${esc(w.maszynaNazwa)}</b> <span class="slaby">${esc(w.maszyna)} · ${esc(w.numer)}</span></div>
          ${w.opisNaprawy ? `<p><span class="slaby">Utrzymanie Ruchu:</span> ${esc(w.opisNaprawy)}</p>` : ''}
          ${w.zdjeciaNaprawy.length ? '<div class="galeria-naprawy"></div>' : ''}
          <p class="slaby">${W.podpisLicznika(w.zatrzymuje)}: <span data-od="${esc(Date.parse(w.czasZgloszenia) || '')}">${esc(Hala.formatLicznika(w.przestojMs))}</span></p>
        </div>
        <form class="formularz">
          <textarea name="uwagi" rows="2" maxlength="1000" placeholder="Uwagi (opcjonalnie)"></textarea>
          <button type="submit" class="zielony szeroki duzy">${esc(teksty(w.zatrzymuje).zatwierdz)}</button>
          <button type="button" class="szeroki" data-nie>Nadal nie działa</button>
        </form>`,
      poOtwarciu: el => {
        // 21.12 (właściciel): miniatura zdjęcia z naprawy, dotknięcie powiększa (L.galeria → L.powiekszenie).
        const gal = el.querySelector('.galeria-naprawy');
        if (gal) L.galeria(gal, w.zdjeciaNaprawy, 'Zdjęcie z naprawy');
        const form = el.querySelector('form');
        form.addEventListener('submit', W.przyWysylce(async ev => {
          ev.preventDefault();
          const zd = await L.zapisz('awaria.potwierdzona', id, L.bezPustych({ uwagi: form.uwagi.value.trim() }));
          if (!zd) return;
          L.zamknijOkno();
          L.poZapisie('Naprawa potwierdzona — przestój zamknięty');
        }));
        form.querySelector('[data-nie]').addEventListener('click', () => odrzuc(id));
      },
    });
  }
  L.potwierdzAwarie = potwierdz;

  async function odrzuc(id) {
    const powod = await L.zapytaj({ tytul: 'Nadal nie działa', pytanie: 'Co jest nie tak? Awaria wróci do Utrzymania Ruchu.',
                                    podpowiedz: 'Np. dalej cieknie olej', przycisk: 'Odeślij do UR', wymagane: true, klasa: 'alarm',
                                    pole: ['awaria.potwierdzenie_odrzucone', 'powod'] });
    if (!powod) return;
    if (await L.zapisz('awaria.potwierdzenie_odrzucone', id, { powod })) L.poZapisie('Awaria wróciła do UR');
  }

  async function anuluj(id) {
    const powod = await L.zapytaj({ tytul: 'Odwołaj awarię', pytanie: 'Dlaczego odwołujesz? (np. fałszywy alarm)',
                                    przycisk: 'Odwołaj awarię', wymagane: true, klasa: 'alarm', pole: ['awaria.anulowana', 'powod'] });
    if (!powod) return;
    if (await L.zapisz('awaria.anulowana', id, { powod })) L.poZapisie('Awaria odwołana');
  }

  async function komentarz(id) {
    const tekst = await L.zapytaj({ tytul: 'Notatka dla UR', podpowiedz: 'Np. maszyna znowu stanęła o 10:20', przycisk: 'Dodaj', wymagane: true,
                                    pole: ['awaria.komentarz', 'tekst'] });
    if (!tekst) return;
    if (await L.zapisz('awaria.komentarz', id, { tekst })) L.poZapisie('Notatka dodana');
  }

  // ------------------------------------------------------------ ekran

  function karta(w) {
    return `<article class="karta awaria ${w.zatrzymuje && w.aktywny ? 'zatrzymanie' : ''} ${w.doPotwierdzenia ? 'do-potwierdzenia' : ''}" data-id="${esc(w.id)}">
      <header>
        <div><b>${esc(w.maszynaNazwa)}</b> <span class="slaby">${esc(w.maszyna)}${w.linia !== linia() ? ' · ' + esc(w.linia) : ''}</span></div>
        <span class="numer slaby">${esc(w.numer)}</span>
      </header>
      <div class="szczegoly">
        <span class="znacznik ${KLASA_STATUSU[w.status] || 'neutral'}">${esc(w.etykieta)}</span>
        <span class="znacznik ${KLASA_PRIORYTETU[w.priorytet] || 'neutral'}">${esc(w.priorytetNazwa)}</span>
        ${w.czeka ? '<span class="znacznik info">czeka na wysłanie</span>' : ''}
      </div>
      ${w.opis ? `<div class="opis-awarii">${esc(w.opis)}</div>` : ''}
      ${w.zdjecia.length ? `<div class="galeria-awarii" data-zdjecia="${esc(w.zdjecia.join(','))}" data-podpis="${esc(w.maszynaNazwa)}"></div>` : ''}
      ${w.mechanik ? `<div class="slaby">Pracownik UR: ${esc(w.mechanik)}</div>` : ''}
      ${w.powodWstrzymania ? `<div class="tekst-uwaga">Wstrzymana: ${esc(w.powodWstrzymania)}</div>` : ''}
      ${w.opisNaprawy && w.doPotwierdzenia ? `<div>Utrzymanie Ruchu: ${esc(w.opisNaprawy)}</div>` : ''}
      <div class="przestoj">${W.podpisLicznika(w.zatrzymuje)} <b ${w.aktywny ? `data-od="${esc(Date.parse(w.czasZgloszenia) || '')}"` : ''}>${esc(Hala.formatLicznika(w.przestojMs))}</b>
        <span class="slaby">od ${esc(w.godzZgloszenia)}</span></div>
      ${w.aktywny ? `<div class="akcje">
        ${w.doPotwierdzenia && w.mozePotwierdzic ? `<p class="pytanie-potwierdzenia">Naprawa zakończona — ${esc(teksty(w.zatrzymuje).pytanie.replace(/^Czy/, 'czy'))}${w.zatrzymuje ? ' Przestój liczy się do potwierdzenia.' : ''}</p>
                               <button type="button" data-a="odrzuc">Nadal nie działa</button>
                               <button type="button" class="zielony" data-a="potwierdz">${esc(teksty(w.zatrzymuje).przycisk)}</button>` : ''}
        <button type="button" class="maly" data-a="komentarz">Notatka</button>
        ${w.mozeAnulowac ? '<button type="button" class="maly" data-a="anuluj">Odwołaj</button>' : ''}
      </div>` : ''}
    </article>`;
  }

  /* Ekran Awaria (UI etap 2, „jedna AWARIA”): dawny czerwony przycisk AWARIA i zakładka „Awarie” to jedna zakładka.
     Od 2026-12-12 (H-23, decyzja właściciela): na górze JEDEN czerwony przycisk „Zgłoś awarię” (trzyma się góry ekranu przy przewijaniu długiej
     listy), zaraz pod nim aktywne awarie linii z „Czy maszyna ruszyła?”. Przycisk rozwija w tym samym miejscu ten sam formularz co dotąd
     (maszyna → priorytet → Wyślij, bez okna; „Zwiń” go chowa, brudnopis zostaje). Szkielet ekranu powstaje raz — kolejne rysowania
     zmieniają tylko listę, żeby przerysowanie co 20 s nie kasowało tego, co lider właśnie wybiera. */
  L.ekrany.awarie = {
    rysuj(el) {
      let miejsce = el.querySelector('.zgloszenie-awarii [data-formularz]');
      if (!miejsce) {
        const ikona = window.GKIkony ? `<span class="ik">${window.GKIkony.html('awaria', 22)}</span>` : '';
        el.innerHTML = `<div class="zglos-pasek"><button type="button" class="alarm szeroki duzy" data-zglos aria-expanded="false" aria-controls="zgloszenie-awarii">${ikona}<span data-napis>Zgłoś awarię</span></button></div>
          <section class="karta zgloszenie-awarii" id="zgloszenie-awarii" aria-labelledby="zgloszenie-tytul" hidden>
            <h2 id="zgloszenie-tytul">${ikona}Zgłoś awarię<button type="button" class="maly zwin-zgloszenie" data-zwin>Zwiń</button></h2><div data-formularz></div></section>
          <div data-lista></div>`;
        miejsce = el.querySelector('[data-formularz]');
        el.querySelector('[data-zglos]').addEventListener('click', () => {
          rozwiniete = true;
          pokazZgloszenie(el);
          // Przycisk bywa dotknięty w połowie długiej listy (trzyma się góry ekranu) — formularz jest na górze ekranu, więc tam wracamy.
          const gora = (document.querySelector('.naglowek') || el).getBoundingClientRect().bottom;      // nagłówek jest przyklejony — formularz staje tuż pod nim
          window.scrollTo(0, Math.max(0, el.querySelector('.zgloszenie-awarii').getBoundingClientRect().top + window.scrollY - Math.max(0, gora) - 8));
        });
        el.querySelector('[data-zwin]').addEventListener('click', () => { rozwiniete = false; pokazZgloszenie(el); });
      }
      rysujZgloszenie(miejsce);
      pokazZgloszenie(el);
      rysujListe(el.querySelector('[data-lista]'));
    },
  };

  function rysujListe(el) {
    const z = hala.zmianaTeraz();
    const od = z ? Date.parse(z.od) : 0;
    const aktywne = wiersze(a => a.aktywny);
    // Po chwili zamknięcia, nie po `zmieniono` — notatka do wczoraj zamkniętej awarii nie wraca jej na listę.
    const zakonczone = wiersze(a => W.zakonczonaNaZmianie(a, od));
    // H-23: najpierw awarie czekające na „ruszyła” tej osoby, potem reszta aktywnych; zakończone na tej zmianie zwinięte pod jedną linią
    // (lista potrafiła mieć kilkanaście kart i spychała aktywne). Rozwinięcie pamiętamy — ekran przerysowuje się co 20 s.
    const ne = W.awarieNaEkranie(aktywne);
    const stoi = W.napisStoiListy(aktywne, hala.slowniki, L.magazyn());
    const otwarteZakonczone = !!(el.querySelector('details.zakonczone-awarie') || {}).open;
    el.innerHTML = `
      <h2 class="naglowek-awarii">Aktywne awarie <span class="slaby">${ne.razem || ''}</span>${stoi ? ` <span class="znacznik alarm">${esc(stoi)}</span>` : ''}${
        ne.doPotwierdzenia.length ? ` <span class="znacznik uwaga">Do potwierdzenia: ${ne.doPotwierdzenia.length}</span>` : ''}</h2>
      ${ne.doPotwierdzenia.concat(ne.reszta).map(karta).join('') || `<p class="pusto">${esc(W.pustyStanAwarii(W.wieleLinii(hala.slowniki), L.magazyn()))}</p>`}
      ${zakonczone.length ? `<details class="zakonczone-awarie"${otwarteZakonczone ? ' open' : ''}><summary>Zakończone na tej zmianie <span class="slaby">${zakonczone.length}</span></summary>${zakonczone.map(karta).join('')}</details>` : ''}`;
    // Zdjęcia ze zgłoszenia (D47) — lokalne (jeszcze w kolejce) albo z huba; dotknięcie otwiera całe zdjęcie.
    for (const g of el.querySelectorAll('.galeria-awarii')) L.galeria(g, g.dataset.zdjecia.split(',').filter(Boolean));
    for (const k of el.querySelectorAll('.karta.awaria')) {
      const id = k.dataset.id;
      k.addEventListener('click', ev => {
        const b = ev.target.closest('[data-a]');
        if (!b) return;
        ({ potwierdz, odrzuc, anuluj, komentarz })[b.dataset.a](id);
      });
    }
  }

  // Wezwanie na każdym ekranie: naprawa czeka na potwierdzenie lidera.
  /* Dla „Szukaj” w nagłówku: awarie widoczne dla tej osoby (jej linia i jej zgłoszenia), także zamknięte z ostatnich dni. */
  L.awarieDoSzukania = () => wiersze();

  L.wezwania.push(() => wiersze(a => a.aktywny && a.status === 'oczekuje_potwierdzenia').filter(w => w.mozePotwierdzic).map(w => ({
    klasa: 'uwaga', akcja: () => potwierdz(w.id),   // słownik kolorów 16.12: czeka na decyzję lidera = żółty
    html: `<b>${esc(w.maszyna)} naprawiona</b> — ${esc(teksty(w.zatrzymuje).wezwanie)}${L.ik('szewron-prawo', 16)}` })));

  // Plakietka na zakładce „Awaria”: ile aktywnych na linii.
  L.poRysowaniu.push(() => L.plakietka('awarie', wiersze(a => a.aktywny).length));

  // Komunikat, gdy UR zmieni status mojej awarii — lider nie musi patrzeć w listę.
  hala.na('zmiana', ({ typ, id, obiekt }) => {
    if (typ === '*') { for (const a of hala.obiekty('awaria')) statusy.set(a.id, a.status); return; }
    if (typ !== 'awaria' || !obiekt) return;
    const byl = statusy.get(id);
    statusy.set(id, obiekt.status);
    if (!byl || byl === obiekt.status || obiekt._oczekuje) return;
    // Magazyn dostaje komunikaty tylko o własnych zgłoszeniach (wózki), reszta — o awariach swojej linii.
    if (L.magazyn() ? (obiekt.dane || {}).zglosil !== (hala.pracownik || {}).id : obiekt.linia !== L.linia()) return;
    const m = (obiekt.dane || {}).maszyna || '';
    if (obiekt.status === 'oczekuje_potwierdzenia') {
      const wz = teksty(!!((stale().priorytety || []).find(p => p.kod === (obiekt.dane || {}).priorytet) || { zatrzymuje: true }).zatrzymuje).wezwanie;
      L.powiadom(`${m}: naprawa zakończona`, wz.charAt(0).toUpperCase() + wz.slice(1), { tag: 'awaria-' + id, adres: '#awarie' });
      L.komunikat(`${m}: naprawa zakończona — potwierdź`, 'ok', 'awaria-' + id);
    } else {
      L.komunikat(`${m}: ${obiekt.etykieta || obiekt.status}`, 'info', 'awaria-' + id);
      if (obiekt.status === 'przyjeta') L.powiadom(`${m}: Pracownik UR w drodze`, '', { tag: 'awaria-' + id, wibracja: 100, adres: '#awarie' });
    }
  });
  hala.na('sesja', () => { statusy.clear(); for (const a of hala.obiekty('awaria')) statusy.set(a.id, a.status); });
  // Po starcie z pamięci telefonu zdarzenia „sesja” nie ma — znane statusy zbieramy przy rysowaniu.
  L.poRysowaniu.push(() => { for (const a of hala.obiekty('awaria')) if (!statusy.has(a.id)) statusy.set(a.id, a.status); });
})();
