/* Panel Zarządczy GK — 📅 Kalendarz zleceń (D71, właściciel 2026-10-15: „Dodaj do aplikacji kalendarz, żeby móc też
   wybierać dni zleceń”).

   Miesiąc: co dnia zlecą zapisane stałe (te same reguły co hub — Hala.wystapieniaStale) i co jest zaplanowane na później
   (D47). Dotknięcie dnia → lista z „Pomiń ten dzień” / „Przywróć” (pole harmonogram.pomin — tylko to jedno wystąpienie,
   seria zostaje), „Zakończ po tym dniu” (harmonogram.do) i „Zmień” (okno zapisanego). Zleceń nie robi Panel — hub.
   Logika: W.kalendarzZlecen (widok.js, testy w panel/testy/widok-testy.js).
   Widoki: Miesiąc, Tydzień (2026-12-05, wariant A — W.tydzienZlecen) i Najbliższe dni; wybór pamiętany na osobę (hala.panel.kalendarz.<id>). */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, $, esc } = P;
  const stan = { rok: 0, miesiac: 0, dzien: null, widok: 'miesiac', dniAgendy: 14, tydzien: null, widokDla: null };
  const WIDOKI = ['miesiac', 'tydzien', 'agenda'];
  // Wybrany widok pamiętany osobno dla każdej osoby w tej przeglądarce (jak filtry Zleceń). Literał „hala.panel.” — test t_dostep pilnuje przedrostka.
  const kluczWidoku = ja => 'hala.panel.kalendarz.' + ja;
  let ostatnie = null;                          // ostatnie dane rysowania — dotknięcie dnia rysuje bez czekania na hub
  // E7 (decyzja właściciela 8.12): podpowiedź (title) wpisu — pełny tytuł, godzina, dla kogo. Jedna dla Miesiąca i Tygodnia:
  // długie tytuły są tam ucięte wielokropkiem, a w Tygodniu podpowiedź nie miała godziny. Układ bez zmian.
  const podpowiedzWpisu = p => `${p.tytul}${p.godziny.length ? ` · ${p.godziny.join(', ')}` : ''}${p.dla ? ` · ${p.dla}` : ''}${p.nieZleca ? ` · ${W.opisNieZleca(p.nieZleca)}` : ''}`;
  // Role, którym serwer pozwala zlecać — zapisane z autorem bez nich serwer pomija (ta sama reguła co lista Zapisanych, stale.js).
  // Noc 20.12: konto ekranu nie zna ról osób — bez ostrzeżeń (W.roleZlecajacychDla).
  const roleZlecajacych = () => W.roleZlecajacychDla(hala.kontrakt, hala.pracownik);
  const kalendarz = () => W.kalendarzZlecen({ slowniki: ostatnie.d.slowniki, pracownicy: ostatnie.d.pracownicy, stale: ostatnie.d.stale,
                                             zlecenia: ostatnie.lista, rok: stan.rok, miesiac: stan.miesiac, teraz: ostatnie.d.teraz, roleZlecajacych: roleZlecajacych() });

  /* Przegląd 2026-12-05: „Dziś” tylko pokazuje bieżący miesiąc — nie zaznacza dnia. Wcześniej dzisiejsza komórka od razu była
     „wybrana” i grafitowa ramka wyboru zakrywała pomarańczową ramkę dnia dzisiejszego — nie było widać, który dzień jest dziś. */
  function ustawDzis() {
    const m = /^(\d{4})-(\d{2})/.exec(W.dzienZakladu(hala.teraz()));
    stan.rok = +m[1]; stan.miesiac = +m[2];
    stan.dzien = null;
  }

  /* Najbliższe dni: lista zamiast siatki — co dnia zlecą zapisane stałe i co zaplanowano na później (W.agendaZlecen). */
  function rysujAgende() {
    const o = ostatnie;
    const dni = W.agendaZlecen({ slowniki: o.d.slowniki, pracownicy: o.d.pracownicy, stale: o.d.stale, zlecenia: o.lista, teraz: o.d.teraz, dni: stan.dniAgendy,
                                 roleZlecajacych: roleZlecajacych() });
    const nazwaDnia = c => {
      const dt = (new Date(`${c.data}T12:00:00Z`).getUTCDay() + 6) % 7;
      return `${c.dzis ? 'Dziś' : W.DNI_NAZWY[dt]}, ${W.dataDluga(`${c.data}T12:00:00Z`)}`;
    };
    $('kal-tytul').textContent = `Najbliższe ${stan.dniAgendy} dni`;
    $('kal-agenda').innerHTML = (dni.map(c => `
      <section class="kal-agenda-dzien${c.swieto ? ' swieto' : ''}">
        <h3><button type="button" class="kal-dzien-link" data-dzien="${c.data}" title="Szczegóły dnia">${esc(nazwaDnia(c))}${P.ik('szewron-prawo', 14).replace('class="ik"', 'class="ik po"')}</button>${c.swieto ? ` <span class="znacznik alarm">${esc(c.swieto)}</span>` : ''}</h3>
        ${c.pozycje.map(p => `<article class="kal-pozycja">
          <div class="opis"><div><b>${p.checklista ? P.ik('lista', 14) : ''}${esc(p.tytul)}</b> ${p.zaplanowane ? '<span class="znacznik neutral">Zaplanowane</span>' : ''}${p.nieZleca ? ` <span class="znacznik alarm" title="${esc(W.opisNieZleca(p.nieZleca))}">Nie zleci się</span>` : ''}</div>
            <div class="slaby">${p.godziny.length ? `${esc(p.godziny.join(', '))} · ` : ''}${esc(p.dla || '')}</div></div></article>`).join('')}
      </section>`).join('') || `<p class="pusto">Nic nie jest zaplanowane na najbliższe ${stan.dniAgendy} dni.</p>`)
      + (stan.dniAgendy < 90 ? '<div class="przyciski"><button type="button" class="maly" data-agenda-wiecej>Pokaż dalej (+14 dni)</button></div>' : '');
  }

  /* Tydzień: poniedziałek wybranego tygodnia; miesiąc (rok, miesiąc) idzie za czwartkiem tygodnia — po powrocie do „Miesiąc”
     widać miesiąc, w którym leży większość tego tygodnia. */
  function ustawTydzien(data) {
    stan.tydzien = W.poczatekTygodnia(data);
    const [r, m] = W.sasiedniDzien(stan.tydzien, 3).split('-');
    stan.rok = +r; stan.miesiac = +m;
  }
  const dzisData = () => W.dzienZakladu(hala.teraz());

  /* Przełącza widok bez rysowania (rysuj() robi resztę). Tydzień startuje od wybranego dnia, a bez niego — od dziś, gdy widać
     bieżący miesiąc, albo od pierwszego dnia oglądanego miesiąca. */
  function pokazWidok(widok) {
    stan.widok = widok;
    if (widok === 'tydzien') {
      const dzis = dzisData();
      const ogladany = stan.rok ? `${stan.rok}-${String(stan.miesiac).padStart(2, '0')}` : dzis.slice(0, 7);
      ustawTydzien(stan.dzien || (dzis.slice(0, 7) === ogladany ? dzis : `${ogladany}-01`));
    }
    for (const b of document.querySelectorAll('[data-kal-widok]')) b.setAttribute('aria-pressed', String(b.dataset.kalWidok === widok));
    for (const b of document.querySelectorAll('#zlecenia-kalendarz [data-kal]')) b.hidden = widok === 'agenda';
    const tydz = widok === 'tydzien';
    const nav = document.querySelectorAll('#zlecenia-kalendarz [data-kal]');
    for (const b of nav) {
      if (+b.dataset.kal === -1) b.setAttribute('aria-label', tydz ? 'Poprzedni tydzień' : 'Poprzedni miesiąc');
      if (+b.dataset.kal === 1) b.setAttribute('aria-label', tydz ? 'Następny tydzień' : 'Następny miesiąc');
    }
    $('kal-siatka').hidden = widok !== 'miesiac';
    $('kal-tydzien').hidden = !tydz;
    $('kal-podpowiedz').hidden = widok === 'agenda';
    $('kal-agenda').hidden = widok !== 'agenda';
  }
  function ustawWidok(widok) {
    if (!WIDOKI.includes(widok)) return;
    pokazWidok(widok);
    const ja = hala.pracownik && hala.pracownik.id;
    if (ja && P.pamiec) P.pamiec.zapisz(kluczWidoku(ja), widok);
    rysuj();
  }
  /* Pierwsze rysowanie dla zalogowanej osoby: jej zapamiętany widok (inna osoba na tym komputerze — jej wybór). */
  function wczytajWidok() {
    const ja = hala.pracownik && hala.pracownik.id;
    if (!ja || stan.widokDla === ja) return;
    stan.widokDla = ja;
    const zapis = P.pamiec ? P.pamiec.czytaj(kluczWidoku(ja)) : null;
    // Czytelność 2 (pkt 16): bez zapamiętanego wyboru telefon zaczyna od „Tydzień” (miesiąc to tam same liczby), komputer od „Miesiąc”.
    pokazWidok(W.widokKalendarza(zapis, !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches)));
  }

  /* Czytelność 2 — zlecenie/kalendarz (pkt 16): znaki wyjątków dnia (W.wyjatkiDnia) — kropki pominięte / poza planem / święto
     i trójkąt „nie zleci”; te same znaki w legendzie nad kalendarzem. Słowami mówi je podpowiedź dnia (W.opisDniaKalendarza). */
  function znakiWyjatkow(c, bez) {
    const w = W.wyjatkiDnia(c);
    const znaki = W.WYJATKI_KALENDARZA.filter(x => w[x.kod] && x.kod !== bez)
      .map(x => (x.kod === 'nieZleca' ? `<span class="kal-znak-wyj nie-zleca">${P.ik('ostrzezenie', 14)}</span>` : `<span class="kal-kropka ${x.kod}"></span>`)).join('');
    return znaki ? `<span class="kal-wyjatki" aria-hidden="true">${znaki}</span>` : '';
  }

  /* „+ Zlecenie na ten dzień” (okno dnia) i „+ Dodaj” (kolumna tygodnia): to samo okno co Zapisane → „+ Nowe → Zlecenie zapisane”,
     tylko z „w dni wybrane w kalendarzu” i tym dniem zaznaczonym. Nic się nie zapisuje bez „Zapisz” w oknie. */
  function dodajNaDzien(data) {
    if (!data || !P.widoki.stale) return;
    if ($('okno-dnia').open) $('okno-dnia').close();
    P.widoki.stale.otworzZ({ rodzaj: 'daty', daty: [data], zmiany: [], termin_rodzaj: 'koniec_zmiany',
                             wymagaj_zdjecia: true, wymagaj_notatki: true, aktywny: true }, undefined, undefined, 'kalendarz');
  }

  /* Tydzień (wariant A, właściciel 2026-12-05): kolumna na dzień — nagłówek (dzień, data, „dziś”, święto, „N zleceń”; dotknięcie =
     okno dnia), pod nim każde zlecenie z godziną, pełnym tytułem i „dla kogo” (dotknięcie = okno dnia), na dole „+ Dodaj”.
     Na telefonie (CSS) dni jeden pod drugim. Te same dane co miesiąc (W.tydzienZlecen → W.kalendarzZlecen). */
  function rysujTydzien() {
    const o = ostatnie;
    const t = W.tydzienZlecen({ slowniki: o.d.slowniki, pracownicy: o.d.pracownicy, stale: o.d.stale, zlecenia: o.lista, data: stan.tydzien,
                                teraz: o.d.teraz, roleZlecajacych: roleZlecajacych() });
    const pisze = P.mozeZapisacStale();
    $('kal-tytul').textContent = t.tytul;
    $('kal-tydzien').innerHTML = t.dni.map((c, i) => {
      const wpisy = c.pozycje.filter(p => !p.pominiety);
      const opis = W.opisDniaKalendarza(c);
      const bloki = wpisy.map(p => `<button type="button" class="kal-blok${p.zaplanowane ? ' plan' : ''}${p.nieZleca ? ' nie-zleca' : ''}" data-dzien="${c.data}"
          title="${esc(podpowiedzWpisu(p))}">
          ${p.godziny.length ? `<span class="kal-blok-godz">${esc(p.godziny.join(', '))}</span>` : ''}
          <span class="kal-blok-tytul">${p.checklista ? P.ik('lista', 14) : ''}${esc(p.tytul)}</span>
          ${p.dla ? `<span class="kal-blok-dla">${esc(p.dla)}</span>` : ''}
          ${p.zaplanowane ? '<span class="znacznik neutral">Zaplanowane</span>' : ''}${p.nieZleca ? '<span class="znacznik alarm">Nie zleci się</span>' : ''}</button>`).join('');
      return `<section class="kal-kolumna${c.dzis ? ' dzis' : ''}${c.przeszly ? ' przeszly' : ''}${c.swieto ? ' swieto' : ''}${c.weekend || i >= 5 ? ' weekend' : ''}" data-data="${c.data}"${c.dzis ? ' aria-current="date"' : ''}>
        <button type="button" class="kal-kolumna-naglowek" data-dzien="${c.data}" aria-label="${esc(opis)}" title="${esc(opis)}">
          <span class="kal-kolumna-dzien">${esc(W.DNI_NAZWY[i])}</span>
          <span class="kal-kolumna-data"><span class="kal-nr-liczba">${c.dzien}</span><span class="kal-kolumna-miesiac">${esc(W.zakresDniPoLudzku(c.data).replace(/^\d+ /, '').replace(/ \d+$/, ''))}</span>${c.dzis ? '<span class="kal-kolumna-dzis">dziś</span>' : ''}</span>
          ${c.swieto ? `<span class="kal-kolumna-swieto">${esc(c.swieto)}</span>` : ''}
          <span class="kal-kolumna-licznik">${c.liczba ? `${c.liczba} ${W.slowoZlecen(c.liczba)}` : 'nic zaplanowanego'}</span>${znakiWyjatkow(c, 'swieto')}</button>
        <div class="kal-kolumna-wpisy">${bloki}</div>
        ${pisze && !c.przeszly ? `<button type="button" class="maly kal-dodaj" data-dodaj="${c.data}" aria-label="${esc(`Dodaj zadanie: ${opis.split(':')[0]}`)}">+ Dodaj</button>` : ''}
      </section>`;
    }).join('');
  }

  function rysuj(d, lista) {
    if (d) ostatnie = { d, lista };
    if (!ostatnie) return;
    wczytajWidok();
    if (!stan.rok) ustawDzis();
    if (stan.widok === 'agenda') { rysujAgende(); return; }
    if (stan.widok === 'tydzien') {
      if (!stan.tydzien) ustawTydzien(dzisData());
      rysujTydzien();
      if ($('okno-dnia').open) rysujDzien(kalendarz().dni.find(c => c.data === stan.dzien));
      return;
    }
    const k = kalendarz();
    $('kal-tytul').textContent = k.tytul;
    $('kal-siatka').innerHTML = W.DNI_NAZWY.map(n => `<span class="kal-naglowek" aria-hidden="true">${esc(n.slice(0, 2))}</span>`).join('')
      + k.dni.map(c => {
        // Przegląd 2026-12-05: licznik ze słowem („3 zlecenia”; na telefonie sama liczba), napis „dziś” przy dacie.
        // Czytelność 2 (właściciel 2026-12-09, pkt 16): w miesiącu same liczby i znaki wyjątków (pominięte / poza planem / nie zleci /
        // święto) — ucięte tytuły („Kontrola gaśnic i apte…”) i „+2 więcej” sprawiały, że każdy dzień wyglądał tak samo, a wyjątki
        // ginęły. Tytuły są w „Tydzień” i w oknie dnia; nazwa święta i wyjątki słowami — w podpowiedzi dnia (title, aria-label).
        const opis = W.opisDniaKalendarza(c);
        return `<button type="button" class="kal-komorka${c.wMiesiacu ? '' : ' poza'}${c.dzis ? ' dzis' : ''}${c.przeszly ? ' przeszly' : ''}${c.swieto ? ' swieto' : ''}${c.weekend ? ' weekend' : ''}${stan.dzien === c.data ? ' wybrany' : ''}"
            data-data="${c.data}" aria-pressed="${stan.dzien === c.data}" aria-label="${esc(opis)}" title="${esc(opis)}"${c.dzis ? ' aria-current="date"' : ''}>
          <span class="kal-nr"><span class="kal-nr-liczba">${c.dzien}</span>${c.dzis ? '<span class="kal-dzis">dziś</span>' : ''}</span>
          ${c.liczba ? `<span class="kal-licznik">${c.liczba}<span class="kal-licznik-slowo"> ${W.slowoZlecen(c.liczba)}</span></span>` : ''}
          ${znakiWyjatkow(c)}</button>`;
      }).join('');
    if ($('okno-dnia').open) rysujDzien(k.dni.find(c => c.data === stan.dzien));       // szczegóły dnia odświeżają się razem z listą
  }

  /* Okno dnia (właściciel 2026-10-27: „nie mogę wejść w dany dzień i szczegółowo zobaczyć, co jest zaplanowane”): dotknięcie dnia
     otwiera okno — na górze, co jest zaplanowane na ten dzień (zmiana, godziny od–do, dla kogo, opis, a przy checkliście każda
     pozycja z godziną, opisem i maszynami), niżej, co już zlecono tego dnia (numer, status, postęp). Te same przyciski:
     Pomiń ten dzień, Zakończ po tym dniu, Zmień. */
  function szczegolyHtml(p) {
    const s = p.szczegoly;
    if (!s) return '';
    const wyst = s.wystapienia.map(x => `<li><b>${esc(x.zmiana || 'Zadanie')}</b> ${esc(x.start)}${x.termin ? `–${esc(x.termin)}` : ''}${x.od ? ` <span class="slaby">(do zrobienia od ${esc(x.od)})</span>` : ''}${
      x.pozycje.length ? `<ol class="kal-pozycje">${x.pozycje.map(q => `<li><span class="slaby">${esc(q.od ? `${q.od}–${q.godz}` : q.godz)}</span> <b>${esc(q.nazwa)}</b>${
        q.maszyny.length ? ` <span class="slaby">· ${q.maszyny.length > 3 ? `${q.maszyny.length} maszyn` : esc(q.maszyny.join(', '))}${q.skan ? ' · ' + P.ik('skan', 14) + 'skan każdej' : ''}</span>` : ''}${
        q.zdjecie ? ' ' + P.ik('aparat') : ''}${q.notatka ? ' ' + P.ik('notatka') : ''}${q.opis ? `<div class="slaby kal-opis">${esc(q.opis)}</div>` : ''}</li>`).join('')}</ol>` : ''}</li>`).join('');
    return `<details class="kal-szczegoly"><summary>Szczegóły</summary>
      ${s.opis ? `<p class="kal-opis">${esc(s.opis)}</p>` : ''}
      <ul class="kal-wyst">${wyst}</ul>
      <p class="slaby">${s.harmonogram ? `${esc(s.harmonogram)} · ` : ''}${s.linia ? `${esc(s.linia)} · ` : ''}${s.maszyny.length ? `maszyny: ${esc(s.maszyny.join(', '))} · ` : ''}${
      s.wymagania.length ? `wymagane: ${esc(s.wymagania.join(', '))}` : ''}${s.pilne ? ' · <b>pilne</b>' : ''}</p></details>`;
  }

  function rysujDzien(c) {
    const el = $('dzien-tresc');
    if (!c) { el.innerHTML = ''; return; }
    const pisze = P.mozeZapisacStale();
    const dt = (new Date(`${c.data}T12:00:00Z`).getUTCDay() + 6) % 7;
    $('t-okno-dnia').innerHTML = `${esc(`${W.DNI_NAZWY[dt]}, ${W.dataDluga(`${c.data}T12:00:00Z`)}`)}${c.swieto ? ` <span class="znacznik alarm">${esc(c.swieto)}</span>` : ''}`;
    const wiersze = c.pozycje.map(p => `
      <article class="kal-pozycja${p.pominiety ? ' pominieta' : ''}" ${p.kod ? `data-kod="${esc(p.kod)}"` : ''}>
        <div class="opis">
          <div><b>${p.checklista ? P.ik('lista', 14) : ''}${esc(p.tytul)}</b> ${p.zaplanowane ? '<span class="znacznik neutral">Zaplanowane</span>' : ''}
            ${p.pominiety ? `<span class="znacznik">${esc(p.pominiety === 'pominięty' ? 'Pominięte' : `Pominięte — ${p.pominiety}`)}</span>` : ''}</div>
          ${p.nieZleca ? `<div class="ostrzezenie-stalego">${esc(W.opisNieZleca(p.nieZleca, pisze && p.kod && !c.przeszly ? '„Zmień”' : ''))}</div>` : ''}
          <div class="slaby">${p.godziny.length ? esc(p.godziny.join(', ')) + ' · ' : ''}${esc(p.dla || '')}</div>
          ${szczegolyHtml(p)}
        </div>
        ${pisze && p.kod && !c.przeszly && W.moznaZmieniacZapisane(((hala.slowniki || {}).zlecenia_stale || {})[p.kod], hala.pracownik) ? `<div class="akcje">
          ${p.pominiety === 'pominięty' ? '<button type="button" class="maly" data-akcja="przywroc">Przywróć</button>'
            : !p.pominiety ? '<button type="button" class="maly" data-akcja="pomin">Pomiń ten dzień</button>' : ''}
          ${!p.pominiety ? '<button type="button" class="maly" data-akcja="zakoncz">Zakończ po tym dniu</button>' : ''}
          <button type="button" class="maly" data-akcja="zmien">Zmień</button></div>` : ''}
      </article>`).join('');
    const zlecone = (c.zlecone || []).map(z => `<li><span class="slaby">${esc(z.godz)}</span> <b>${esc(z.tytul)}</b> <span class="slaby">${esc(z.numer)} · ${esc(z.status)}${
      z.postep ? ` · ${P.ik('lista', 14)}${z.postep.gotowe}/${z.postep.wszystkie}` : ''}${z.stale ? ' · ' + P.ik('powtarzaj') : ''}</span></li>`).join('');
    $('dzien-dodaj').hidden = !(pisze && !c.przeszly);
    el.innerHTML = `<h3>${c.przeszly ? 'Było zaplanowane' : 'Zaplanowane'}</h3>`
      + (wiersze || `<p class="pusto">${c.przeszly ? 'Tego dnia nic nie było zaplanowane.' : 'Nic zaplanowanego.'}${pisze && !c.przeszly ? ' Dodasz je przyciskiem „+ Zadanie na ten dzień”.' : ''}</p>`)
      + (zlecone ? `<h3>Zlecone tego dnia (${c.zlecone.length})</h3><ul class="kal-zlecone">${zlecone}</ul>` : '');
  }

  function otworzDzien() {
    const k = ostatnie && kalendarz();
    rysujDzien(k && k.dni.find(c => c.data === stan.dzien));
    if (!$('okno-dnia').open) $('okno-dnia').showModal();
  }

  async function zapiszHarmonogram(kod, zmiana, komunikat) {
    const s = ((hala.slowniki || {}).zlecenia_stale || {})[kod];
    if (!s) return;
    // Autor = kto zapisuje: od teraz hub zleca w imieniu tej osoby (kontrakt — hub to sprawdza), jak „Wstrzymaj”.
    const wartosc = Object.assign({}, s, { harmonogram: zmiana(Object.assign({}, s.harmonogram || {})), autor: hala.pracownik.id });
    await hala.zapisz('slownik.zapisany', `zlecenia_stale/${kod}`, { slownik: 'zlecenia_stale', klucz: kod, wartosc });
    P.komunikat(komunikat, 'ok');
  }

  $('zlecenia-kalendarz').addEventListener('click', async ev => {
    const widok = ev.target.closest('[data-kal-widok]');
    if (widok) { ustawWidok(widok.dataset.kalWidok); return; }
    if (ev.target.closest('[data-agenda-wiecej]')) { stan.dniAgendy += 14; rysuj(); return; }
    const dodaj = ev.target.closest('[data-dodaj]');
    if (dodaj) { dodajNaDzien(dodaj.dataset.dodaj); return; }
    const wDzien = ev.target.closest('[data-dzien]');
    if (wDzien) {
      const [r, m] = wDzien.dataset.dzien.split('-');
      stan.rok = +r; stan.miesiac = +m; stan.dzien = wDzien.dataset.dzien;
      otworzDzien();
      return;
    }
    const nav = ev.target.closest('[data-kal]');
    if (nav) {
      if (stan.widok === 'tydzien') ustawTydzien(+nav.dataset.kal === 0 ? dzisData() : W.sasiedniDzien(stan.tydzien, 7 * (+nav.dataset.kal)));
      else if (+nav.dataset.kal === 0) ustawDzis();
      else {
        const d = new Date(Date.UTC(stan.rok, stan.miesiac - 1 + (+nav.dataset.kal), 1));
        stan.rok = d.getUTCFullYear(); stan.miesiac = d.getUTCMonth() + 1;
      }
      rysuj();
      return;
    }
    const dzien = ev.target.closest('.kal-komorka');
    if (dzien) { stan.dzien = dzien.dataset.data; rysuj(); otworzDzien(); return; }
  });
  $('okno-dnia').querySelector('[data-zamknij]').addEventListener('click', () => $('okno-dnia').close());

  /* Poprzedni / następny dzień w otwartym oknie — siatka idzie za dniem (także do innego miesiąca), okno zostaje otwarte. */
  function przejdzODzien(krok) {
    if (!stan.dzien) return;
    stan.dzien = W.sasiedniDzien(stan.dzien, krok);
    if (stan.widok === 'tydzien') stan.tydzien = W.poczatekTygodnia(stan.dzien);       // kolumny idą za dniem
    const [r, m] = stan.dzien.split('-');
    stan.rok = +r; stan.miesiac = +m;
    rysuj();
    otworzDzien();
  }
  $('okno-dnia').addEventListener('keydown', ev => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    if (ev.target.closest('input, select, textarea, summary')) return;      // strzałki w polu i w „Szczegóły” zostają dla nich
    ev.preventDefault();
    przejdzODzien(ev.key === 'ArrowLeft' ? -1 : 1);
  });
  $('dzien-dodaj').addEventListener('click', () => dodajNaDzien(stan.dzien));
  $('okno-dnia').addEventListener('click', async ev => {
    const krok = ev.target.closest('[data-dzien-krok]');
    if (krok) { przejdzODzien(+krok.dataset.dzienKrok); return; }
    const b = ev.target.closest('[data-akcja]');
    if (!b) return;
    const kod = b.closest('[data-kod]').dataset.kod;
    const data = stan.dzien;
    const s = ((hala.slowniki || {}).zlecenia_stale || {})[kod];
    if (!s || !data) return;
    try {
      if (b.dataset.akcja === 'zmien') { $('okno-dnia').close(); P.widoki.stale.otworzKod(kod, 'kalendarz'); }
      if (b.dataset.akcja === 'pomin' || b.dataset.akcja === 'przywroc')
        await zapiszHarmonogram(kod, h => W.przelaczDzien(h, data),
                                b.dataset.akcja === 'pomin' ? `Pominięte ${+data.slice(8)}.${data.slice(5, 7)} — pozostałe dni bez zmian` : 'Przywrócone');
      if (b.dataset.akcja === 'zakoncz') {
        if (!(await P.potwierdz('Zakończyć to zapisane zadanie?', `„${s.tytul}” — ostatni raz ${data}. Później serwer już go nie zleci; wcześniejsze zadania zostają.`, 'Zakończ'))) return;
        await zapiszHarmonogram(kod, h => Object.assign(h, { do: data }), 'Zakończone po tym dniu');
      }
    } catch (e) { P.komunikat(P.komunikatBledu(e), 'blad'); }
  });

  P.widoki.kalendarz = { rysuj };
})();
