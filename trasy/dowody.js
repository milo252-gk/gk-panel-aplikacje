/* Statusy z bazy są jednym słowem bez ogonków — na wydruk dla klienta
   nie nadają się w takiej postaci. */
const OPIS_STATUSU = {
  oczekuje: 'DO ZROBIENIA', zaplanowane: 'ZAPLANOWANE',
  odwolany: 'ZDJĘTE Z TRASY', w_toku: 'W TRAKCIE',
};

/* Dowód dostawy: zdjęcia i podpis w programie, historia klienta, szukanie
   po numerze WZ i wydruk potwierdzenia na jedną kartkę.

   Do tej pory program zbierał dowody, których nie dało się użyć — mówił
   biuru „poszukaj w folderze pliki/ i dopasuj ręcznie". Reklamacja kończyła
   się korektą faktury, bo taniej było odpuścić niż szukać.                  */

/* Token do oglądania plików. Osobny od sesji, ważny godzinę i pozwalający
   wyłącznie czytać — adresy zdjęć trafiają do pamięci podręcznej przeglądarki,
   więc nie może być w nich tokenu sesji. */
let tokenPlikow = { wartosc: '', do: 0 };

async function tokenDoPlikow() {
  if (tokenPlikow.wartosc && Date.now() < tokenPlikow.do) return tokenPlikow.wartosc;
  const w = await API.post('/api/eksport/token', { zakres: 'pliki' });
  // Token do plików żyje 30 minut, więc odświeżamy go z zapasem po 25.
  tokenPlikow = { wartosc: w.token, do: Date.now() + 25 * 60 * 1000 };
  return tokenPlikow.wartosc;
}

/* adresDanych(): na GitHub Pages zdjęcia leżą w programie w biurze, pod adresem
   tunelu — goły „/pliki/…” pytałby o nie GitHuba i dawał puste ramki. */
function adresPliku(sciezka, token) {
  return adresDanych('/pliki/' + sciezka.split('/').map(encodeURIComponent).join('/'))
    + '?t=' + encodeURIComponent(token);
}

/* 18.12 (właściciel: WZ także jako PDF i inny plik): plik inny niż zdjęcie — program nadaje mu rozszerzenie z BAJTÓW pliku (jpg, png,
   pdf, „plik”…), więc po rozszerzeniu ścieżki wiemy, czy pokazać miniaturę. Czysta funkcja. */
function plikJestObrazem(sciezka) {
  return /\.(jpe?g|png|webp|gif)$/i.test(String(sciezka || ''));
}

/* Kafelek pliku WZ (PDF, skan, arkusz) w miejscu miniatury: ikona dokumentu, nazwa pliku i (opcjonalnie) napis „WZ 1 (246/12/26)”.
   Dotknięcie otwiera plik w nowej karcie — PDF program pokazuje w karcie, inne pliki przeglądarka pobiera. Bez data-powieksz. */
function htmlPlikuWz(adres, nazwa, napis) {
  return `<a class="dowod dowod-plik" href="${escHtml(adres)}" target="_blank" rel="noopener" title="Otwórz plik: ${escHtml(nazwa || 'Plik WZ')}">
      ${ikonka('dokument', 28)}<span class="nazwa-pliku">${escHtml(nazwa || 'Plik WZ')}</span>${napis ? `<span class="podpis-wz">${escHtml(napis)}</span>` : ''}</a>`;
}

/* Napis zdjęcia WZ (16.12): „WZ 1 (246/12/26)”, „WZ 1” albo '' — z pól wz_lp / wz_numer dopisanych przez serwer.
   Czysta funkcja (ta sama reguła co etykieta_zdjecia_wz w trasex.py). */
function etykietaZdjeciaWz(z) {
  if (!z || !z.wz_lp) return '';
  return 'WZ ' + z.wz_lp + (z.wz_numer ? ' (' + z.wz_numer + ')' : '');
}

/* --------------------------------------------------- galeria załączników */

async function oknoZalacznikow(przystanekId, tytul) {
  // 15.12 (właściciel: „przy każdym zdjęciu widać, czego dotyczy”): okno otwiera się też z Historii klienta i Szukaj, gdzie nie ma
  // otoczenia trasy — linia „Nr 413 · data · kierowca · auto · adres” z danych potwierdzenia (te same uprawnienia); bez nich okno jak dawniej.
  const [zalaczniki, token, kontekst] = await Promise.all([
    API.get(`/api/przystanki/${przystanekId}/zalaczniki`),
    tokenDoPlikow(),
    API.get(`/api/przystanki/${przystanekId}/potwierdzenie`).catch(() => null),
  ]);
  if (!zalaczniki.length) {
    komunikat('Ten punkt nie ma zdjęć, podpisu ani zdjęcia z załadunku');
    return;
  }
  const podpisy = zalaczniki.filter(z => z.typ === 'podpis');
  const zdjecia = zalaczniki.filter(z => z.typ === 'zdjecie');
  // Zdjęcia z rampy to osobny dowód — na co bus był ładowany, a nie co
  // klient odebrał. Przy sporze „przywieźliście nie to" liczy się właśnie ono.
  const zaladunek = zalaczniki.filter(z => z.typ === 'zaladunek');
  // „Do zabrania dodatkowo” (7.12) to zdjęcie od BIURA, nie dowód kierowcy — osobna sekcja na końcu, z podpisem skąd jest.
  const doZabrania = zalaczniki.filter(z => z.typ === 'do_zabrania');
  // Dokument WZ (15.12.2026): zdjęcie kierowcy przy punkcie i — osobno podpisane — zdjęcie, z którego biuro wzięło numer.
  // Kolejność grup (właściciel 14.12): WZ, ładunek, podpis — potem Załadunek z rana i „Do zabrania”.
  const wz = zalaczniki.filter(z => z.typ === 'wz');
  const wzBiura = zalaczniki.filter(z => z.typ === 'wz_biuro');
  const wzZaladunku = zalaczniki.filter(z => z.typ === 'wz_zaladunek');    // WZ od kierowcy rano przy Załadunku (14.12, kilka WZ)
  const opisKontekstu = kontekst ? [napisNrTrasy({ id: kontekst.trasa }), kontekst.data ? dzienNaEkranie(kontekst.data) : '',
    kontekst.kierowca_imie || 'bez kierowcy', (kontekst.pojazd_nazwa || 'bez auta') + (kontekst.rejestracja ? ` (${kontekst.rejestracja})` : ''),
    typeof adresJednymCiagiem === 'function' ? adresJednymCiagiem(kontekst) : ''].filter(Boolean).join(' · ') : '';
  // Podpis zdjęcia w powiększeniu: rodzaj dowodu i chwila zapisu (np. „dokument WZ · 14.12.2026 10:32”).
  const podpisZdjecia = (z, alt) => [alt, z.utworzono && typeof czasNaEkran === 'function' ? czasNaEkran(z.utworzono) : ''].filter(Boolean).join(' · ');
  // data-powieksz: te zdjęcia też otwierają się w powiększeniu nad oknem ze strzałkami (wydanie 14.12), jak pozostałe dowody.
  // 16.12: zdjęcie WZ ma pod miniaturą swój napis „WZ 1 (246/12/26)” (który WZ punktu i numer biura — pola od serwera).
  const galeria = (lista, rodzaj) => `<div class="galeria">${lista.map(z => {
    const wzNapis = etykietaZdjeciaWz(z);
    const alt = wzNapis ? (rodzaj === 'dokument WZ' ? wzNapis : rodzaj + ' · ' + wzNapis) : rodzaj;
    if (!plikJestObrazem(z.plik)) return htmlPlikuWz(adresPliku(z.plik, token), z.wz_nazwa || 'Plik WZ', wzNapis);    // 18.12: PDF, skan…
    return `
          <a class="dowod" href="${escHtml(adresPliku(z.plik, token))}" target="_blank" rel="noopener" title="${escHtml(podpisZdjecia(z, alt))}"
             data-powieksz="${escHtml(adresPliku(z.plik, token))}" data-rodzaj="${escHtml(podpisZdjecia(z, alt))}">
            <img src="${escHtml(adresPliku(z.plik, token))}" alt="${escHtml(alt)}" loading="lazy">${
              wzNapis ? `<span class="podpis-wz">${escHtml(wzNapis)}</span>` : ''}
          </a>`;
  }).join('')}</div>`;

  okno({
    tytul: 'Dowód dostawy — ' + (tytul || ''),
    szerokie: true,
    tresc: `
      ${opisKontekstu ? `<p class="male slaby" style="margin:0 0 12px">${escHtml(opisKontekstu)}</p>` : ''}
      ${wz.length || wzBiura.length || wzZaladunku.length ? `<h3>Dokument WZ${wz.length > 1 ? ` (${wz.length})` : ''}</h3>${galeria(wz, 'dokument WZ')}${
        wzZaladunku.length ? `<div class="male slaby" style="margin-top:6px">Przy załadunku:</div>${galeria(wzZaladunku, 'WZ przy załadunku')}` : ''}${
        wzBiura.length ? `<div class="male slaby" style="margin-top:6px">WZ dodany przez biuro (zdjęcie lub plik):</div>${galeria(wzBiura, 'WZ od biura')}` : ''}` : ''}
      ${zdjecia.length ? `<h3 style="margin-top:16px">Zdjęcie ładunku${zdjecia.length > 1 ? ` (${zdjecia.length})` : ''}</h3>${galeria(zdjecia, 'zdjęcie')}` : ''}
      ${podpisy.length ? `<h3 style="margin-top:16px">Podpis odbierającego</h3>
        <div class="galeria">${podpisy.map(z => `
          <a class="dowod" href="${adresPliku(z.plik, token)}" target="_blank" rel="noopener"
             data-powieksz="${escHtml(adresPliku(z.plik, token))}" data-rodzaj="Podpis odbierającego">
            <img src="${adresPliku(z.plik, token)}" alt="podpis" loading="lazy">
          </a>`).join('')}</div>` : ''}
      ${zaladunek.length ? `<h3 style="margin-top:16px">Załadunek (${zaladunek.length})</h3>
        <div class="galeria">${zaladunek.map(z => `
          <a class="dowod" href="${adresPliku(z.plik, token)}" target="_blank" rel="noopener"
             data-powieksz="${escHtml(adresPliku(z.plik, token))}" data-rodzaj="Załadunek">
            <img src="${adresPliku(z.plik, token)}" alt="załadunek" loading="lazy">
          </a>`).join('')}</div>` : ''}
      ${doZabrania.length ? `<h3 style="margin-top:16px">Do zabrania dodatkowo — od biura (${doZabrania.length})</h3>
        <div class="galeria">${doZabrania.map(z => `
          <a class="dowod" href="${escHtml(adresPliku(z.plik, token))}" target="_blank" rel="noopener"
             data-powieksz="${escHtml(adresPliku(z.plik, token))}" data-rodzaj="Do zabrania dodatkowo">
            <img src="${escHtml(adresPliku(z.plik, token))}" alt="do zabrania" loading="lazy">
          </a>`).join('')}</div>` : ''}
      <p class="male slaby" style="margin-top:14px">Dotknij, żeby powiększyć.
        Pliki leżą też w folderze <code>pliki/</code> obok programu.</p>`,
    // 14.12.2026: dotknięcie otwiera powiększenie nad tym oknem ze strzałkami po wszystkich zdjęciach punktu (biuro.js), a nie
    // nową kartę przeglądarki (w oknie aplikacji to było dużo klikania). Ctrl+klik dalej otwiera plik w nowej karcie.
    poOtwarciu: pole => { if (typeof podepnijPowiekszenia === 'function') podepnijPowiekszenia(pole, [tytul || '', kontekst ? napisNrTrasy({ id: kontekst.trasa }) : ''].filter(Boolean).join(' · ')); },
    przyciski: [
      { napis: 'Zamknij', klik: z => z() },
      { napis: 'Wydrukuj potwierdzenie', ikona: 'drukuj', klasa: 'glowny',
        klik: () => wydrukPotwierdzenia(przystanekId) },
    ],
  });
}

/* ------------------------------------------ wydruk potwierdzenia na A4 */

async function wydrukPotwierdzenia(przystanekId) {
  const [p, token] = await Promise.all([
    API.get(`/api/przystanki/${przystanekId}/potwierdzenie`),
    tokenDoPlikow(),
  ]);
  const podpis = (p.zalaczniki || []).find(z => z.typ === 'podpis');
  // Kolejność (właściciel 14.12): WZ, ładunek, podpis.
  const zdjecia = [...(p.zalaczniki || []).filter(z => z.typ === 'wz'), ...(p.zalaczniki || []).filter(
    z => z.typ === 'zdjecie' || z.typ === 'zaladunek')].slice(0, 4);
  const adres = adresJednymCiagiem(p);   // ta sama funkcja co wszędzie indziej

  const okienko = window.open('', '_blank');
  if (!okienko) { komunikat('Przeglądarka zablokowała nowe okno — pozwól na wyskakujące okna', 'blad'); return; }
  /* To jest DOKUMENT DO DRUKU dla klienta, nie ekran programu. Osobne okno,
     osobne drzewo DOM, własny <style> bez odnośnika do style.css — nic tu nie
     dziedziczy tokenów motywu i dziedziczyć nie ma. Zostaje jasny także wtedy,
     gdy biuro pracuje na motywie ciemnym; color-scheme:light jest po to, żeby
     przeglądarka z wymuszonym trybem ciemnym nie zainwertowała klientowi
     potwierdzenia odbioru towaru. Nie podpinać tego pod motyw.              */
  okienko.document.write(`<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8">
    <meta name="color-scheme" content="light">
    <title>Potwierdzenie dostawy — ${escHtml(p.klient_nazwa)}</title>
    <style>
      *{box-sizing:border-box}
      body{font:13px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;
           color:#16232f;background:#fff;
           margin:0;padding:18mm 16mm}
      h1{font-size:21px;margin:0 0 2px}
      .pod{color:#63707e;margin:0 0 18px;font-size:12px}
      table{width:100%;border-collapse:collapse;margin-bottom:16px}
      th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #dfe5ec;vertical-align:top}
      th{width:34%;color:#63707e;font-weight:600}
      .status{display:inline-block;padding:3px 10px;border-radius:99px;font-weight:700}
      .ok{background:#e4f4ea;color:#1d7a45}
      .zle{background:#fceaeb;color:#b5232f}
      .podpis{border:1px solid #dfe5ec;border-radius:6px;max-width:320px;max-height:150px}
      .zdjecia{display:flex;gap:8px;flex-wrap:wrap}
      .zdjecia img{width:150px;height:150px;object-fit:cover;border:1px solid #dfe5ec;border-radius:6px}
      .zdjecia figure{margin:0}
      .zdjecia figcaption{font-size:11px;font-weight:600;text-align:center;margin-top:2px}
      .stopka{margin-top:26px;color:#63707e;font-size:11px;border-top:1px solid #dfe5ec;padding-top:8px}
      @media print{body{padding:10mm} .nodruku{display:none}}
    </style></head><body>
    <h1>Potwierdzenie dostawy</h1>
    <p class="pod">${escHtml(p.firma || '')}${p.baza_adres ? ' · ' + escHtml(p.baza_adres) : ''}</p>
    <table>
      <tr><th>Klient</th><td><b>${escHtml(p.klient_nazwa)}</b>${p.nip ? '<br>NIP ' + escHtml(p.nip) : ''}</td></tr>
      <tr><th>Adres dostawy</th><td>${escHtml(adres) || '—'}</td></tr>
      <tr><th>Data</th><td>${escHtml(polskaData(p.data))}${
        p.zamkniete_o ? ', godz. ' + escHtml(String(p.zamkniete_o).slice(11, 16)) : ''}</td></tr>
      <tr><th>Status</th><td><span class="status ${p.status === 'dostarczone' ? 'ok' : 'zle'}">${
        p.status === 'dostarczone' ? 'DOSTARCZONE'
        : p.status === 'nieudane' ? 'NIEUDANA: ' + escHtml(p.powod || '')
        : escHtml(OPIS_STATUSU[p.status] || p.status.toUpperCase())}</span></td></tr>
      ${p.towar ? `<tr><th>Towar</th><td>${escHtml(p.towar)}</td></tr>` : ''}
      ${p.dokument ? `<tr><th>Numer zamówienia</th><td>${escHtml(p.dokument)}</td></tr>` : ''}
      ${p.wz_numer ? `<tr><th>Dokument WZ</th><td>${escHtml(p.wz_numer)}${p.wz_potw_o ? (p.wz_potw_sposob === 'zdjecie' ? ' — kierowca zrobił zdjęcie WZ' : ' — potwierdzone przez kierowcę') : ''}</td></tr>` : ''}
      ${p.odebral ? `<tr><th>Odebrał</th><td><b>${escHtml(p.odebral)}</b></td></tr>` : ''}
      ${p.notatka ? `<tr><th>Uwagi</th><td>${escHtml(p.notatka)}</td></tr>` : ''}
      ${p.trasa ? `<tr><th>Trasa</th><td>Nr ${escHtml(String(p.trasa))}</td></tr>` : ''}
      <tr><th>Kierowca</th><td>${escHtml(p.kierowca_imie || '—')}${
        p.pojazd_nazwa ? ' · ' + escHtml(p.pojazd_nazwa) : ''}${
        p.rejestracja ? ' (' + escHtml(p.rejestracja) + ')' : ''}</td></tr>
    </table>
    ${zdjecia.length ? `<p style="margin-top:16px"><b>Zdjęcia z dostawy</b></p>
      <div class="zdjecia">${zdjecia.map(z => etykietaZdjeciaWz(z)
        ? `<figure><img src="${escHtml(adresPliku(z.plik, token))}" alt="${escHtml(etykietaZdjeciaWz(z))}"><figcaption>${escHtml(etykietaZdjeciaWz(z))}</figcaption></figure>`
        : `<img src="${adresPliku(z.plik, token)}" alt="zdjęcie">`).join('')}</div>` : ''}
    ${podpis ? `<p style="margin-top:16px"><b>Podpis odbierającego</b></p>
      <img class="podpis" src="${adresPliku(podpis.plik, token)}" alt="podpis">` : ''}
    <div class="stopka">Wydrukowano ${escHtml(czasTeraz())} z GK Strefa Płyt.</div>
    <p class="nodruku" style="margin-top:20px">
      <button id="druk-drukuj" style="padding:10px 18px;font-size:14px">Drukuj</button></p>
    </body></html>`);
  okienko.document.close();
  // 21.12: obsługa przycisku z kodu, nie atrybutem onclick (raport CSP script-src-attr przy każdym wydruku).
  const drukuj = okienko.document.getElementById('druk-drukuj');
  if (drukuj) drukuj.addEventListener('click', () => okienko.print());
}

/* ----------------------------------------------- historia dostaw klienta */

async function oknoHistoriiKlienta(klientId, nazwa) {
  const historia = await API.get(`/api/klienci/${klientId}/historia`);
  const wiersz = (h) => `<tr>
      <td>${escHtml(dzienNaEkranie(h.data))}</td>
      <td><span class="plakietka p-${h.status}">${
        h.status === 'dostarczone' ? ikonka('haczyk') : h.status === 'nieudane' ? ikonka('zamknij') + escHtml(h.powod || '') : escHtml(h.status)
      }</span></td>
      <td class="male" data-etykieta="Nr zamówienia">${escHtml(h.dokument || '')}${h.wz_numer ? (h.dokument ? '<br>' : '') + escHtml(h.wz_numer) : ''}</td>
      <td class="male" data-etykieta="Towar">${escHtml((h.towar || '').slice(0, 40))}</td>
      <td class="male" data-etykieta="Odebrał">${escHtml(h.odebral || '')}</td>
      <td class="male" data-etykieta="Kierowca">${escHtml(h.kierowca_imie || '')}</td>
      <td>${h.ile_zalacznikow
        ? `<button class="maly" data-dowod="${h.id}">${ikonka('spinacz')}${h.ile_zalacznikow}</button>` : ''}</td>
    </tr>`;

  okno({
    tytul: 'Historia dostaw — ' + (nazwa || ''),
    szerokie: true,
    tresc: historia.length ? `
      <p class="male slaby">${historia.length} ${odmiana(historia.length, 'dostawa', 'dostawy', 'dostaw')}
        · ${historia.filter(h => h.status === 'nieudane').length} nieudanych</p>
      <div class="tabela-przewijana historia-dostaw">
        <table class="tabela-karty"><thead><tr><th>Dzień</th><th>Status</th><th>Nr zamówienia</th><th>Towar</th>
          <th>Odebrał</th><th>Kierowca</th><th></th></tr></thead>
        <tbody>${historia.map(wiersz).join('')}</tbody></table>
      </div>`
      : '<div class="pusto">Ten klient nie miał jeszcze żadnej dostawy.</div>',
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-dowod]').forEach(b =>
        b.onclick = () => oknoZalacznikow(Number(b.dataset.dowod), nazwa));
    },
  });
}

/* ------------------------------------------------- szukanie dostawy */

function oknoSzukania(poczatkowa) {
  okno({
    tytul: 'Szukaj dostawy',
    szerokie: true,
    tresc: `
      <p class="male slaby">Szukam w numerach zamówień, nazwach klientów, towarze,
        nazwisku odbierającego i notatkach kierowcy. Reklamacja zwykle zaczyna się
        od numeru WZ, nie od daty.</p>
      <input id="sz-fraza" placeholder="np. 819587, Bud-Mat, Kowalski" autocomplete="off">
      <div id="sz-wyniki" style="margin-top:14px"></div>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      const wejscie = pole.querySelector('#sz-fraza');
      const wyniki = pole.querySelector('#sz-wyniki');
      let zegar = null;
      wejscie.focus();
      if (poczatkowa) { wejscie.value = poczatkowa; setTimeout(() => wejscie.oninput(), 0); }
      wejscie.oninput = () => {
        clearTimeout(zegar);
        const fraza = wejscie.value.trim();
        if (fraza.length < 2) { wyniki.innerHTML = ''; return; }
        zegar = setTimeout(async () => {
          const lista = await API.get('/api/szukaj?q=' + encodeURIComponent(fraza))
            .catch(() => null);
          if (!lista) return;
          wyniki.innerHTML = lista.length ? `
            <div class="male slaby">${lista.length} ${odmiana(lista.length,
              'wynik', 'wyniki', 'wyników')}</div>
            <div class="tabela-przewijana" style="max-height:50vh;overflow-y:auto">
            <table><thead><tr><th>Dzień</th><th>Klient</th><th>Nr zamówienia</th>
              <th>Status</th><th>Kierowca</th><th>Odebrał</th><th></th></tr></thead>
            <tbody>${lista.map(h => `<tr>
              <td>${escHtml(dzienNaEkranie(h.data))}${h.trasa ? `<br><span class="male slaby">${escHtml(napisNrTrasy({ id: h.trasa }))}</span>` : ''}</td>
              <td><b>${escHtml(h.klient_nazwa)}</b></td>
              <td class="male">${escHtml(h.dokument || '')}</td>
              <td><span class="plakietka p-${h.status}">${
                h.status === 'dostarczone' ? ikonka('haczyk') : h.status === 'nieudane'
                  ? ikonka('zamknij') + escHtml(h.powod || '') : escHtml(h.status)}</span>${
                // „Gdzie jest mój towar" — biuro ma odpowiedzieć bez otwierania trasy.
                h.status === 'oczekuje' && h.kolejnosc ? `<br><span class="male slaby">${
                  h.kolejnosc}. z ${h.punktow_trasy || '?'}</span>` : ''}</td>
              <td class="male">${escHtml(h.kierowca_imie || '—')}</td>
              <td class="male">${escHtml(h.odebral || '')}</td>
              <td class="przyciski">
                ${h.ile_zalacznikow ? `<button class="maly" data-dowod="${h.id}"
                  data-nazwa="${escHtml(h.klient_nazwa)}">${ikonka('spinacz')}${h.ile_zalacznikow}</button>` : ''}
                <button class="maly" data-trasa="${h.trasa}" title="Pokaż trasę" aria-label="Pokaż trasę">${ikonka('mapa')}</button>
                <button class="maly" data-druk="${h.id}" title="Wydrukuj potwierdzenie" aria-label="Wydrukuj potwierdzenie">${ikonka('drukuj')}</button></td>
            </tr>`).join('')}</tbody></table></div>`
            : '<div class="pusto">Nic nie znaleziono.</div>';
          wyniki.querySelectorAll('[data-dowod]').forEach(b =>
            b.onclick = () => oknoZalacznikow(Number(b.dataset.dowod), b.dataset.nazwa));
          wyniki.querySelectorAll('[data-druk]').forEach(b =>
            b.onclick = () => wydrukPotwierdzenia(Number(b.dataset.druk)));
          wyniki.querySelectorAll('[data-trasa]').forEach(b =>
            b.onclick = () => { zamknijOkno(); pokazEkran('trasa', { id: Number(b.dataset.trasa) }); });
        }, 350);
      };
    },
  });
}


/* ------------------------------------------- jedno pole „Szukaj” w nagłówku
   Ocena UX 2026-11-17 (D4): biuro szuka w jednym miejscu — po kliencie, numerze dokumentu (np. „ZO 0188/11/26”),
   kierowcy, nazwie trasy i dostawie — i od razu przechodzi do trasy / klienta. Rozszerza dotychczasowe „Szukaj dostawy”
   (okno z dowodami i wydrukiem zostaje: przycisk „Pełna lista…” otwiera je z wpisaną frazą). Serwer: GET
   /api/szukaj-globalne (dopisany; /api/szukaj bez zmian). Konto „podgląd” też szuka (czysty odczyt planu). */
const STATUS_DOSTAWY_SZUKAJ = { dostarczone: ['haczyk', 'dostarczone'], nieudane: ['zamknij', 'nieudana'], oczekuje: ['', 'czeka'], odwolany: ['', 'odwołana'] };
function statusDostawySzukaj(status) {
  const w = STATUS_DOSTAWY_SZUKAJ[status];
  return w ? (w[0] ? ikonka(w[0]) : '') + w[1] : escHtml(status);
}

/* Wybór właściciela 7.12 (T-08): dlaczego dostawa jest w wynikach, gdy frazy nie widać w wierszu. Serwer szuka także po tym,
   kto odebrał, po towarze, nazwie trasy i notatce kierowcy — wiersz pokazuje tylko klienta, dokument i kierowcę, więc
   dostawa innego klienta wyglądała na pomyłkę. Liczone w przeglądarce z pól, które odpowiedź już ma (notatki w niej nie ma,
   stąd ogólne „pasuje w notatce”, gdy żadne inne pole nie zawiera frazy). Zwraca [podpis, wartość] albo null. */
function powodTrafienia(h, fraza) {
  const f = String(fraza || '').trim().toLowerCase();
  if (f.length < 2) return null;
  const ma = x => String(x || '').toLowerCase().includes(f);
  const czysty = x => String(x || '').toUpperCase().replace(/[^0-9A-ZĄĆĘŁŃÓŚŹŻ]/g, '');
  if (ma(h.klient_nazwa) || ma(h.dokument) || ma(h.kierowca_imie)) return null;      // to widać w wierszu
  if (czysty(fraza).length >= 4 && czysty(h.dokument).includes(czysty(fraza))) return null;   // numer zapisany inaczej
  if (ma(h.odebral)) return ['odebrał', h.odebral];
  if (ma(h.towar)) return ['towar', h.towar];
  if (ma(h.trasa_nazwa)) return ['trasa', h.trasa_nazwa];
  return ['pasuje w notatce', ''];
}

function htmlWynikowSzukania(d) {
  const trasy = d.trasy || [], dostawy = d.dostawy || [], klienci = d.klienci || [];
  if (!trasy.length && !dostawy.length && !klienci.length) return '<div class="pusto">Nic nie znaleziono.</div>';
  const trafienie = h => {
    const p = powodTrafienia(h, d.q);
    if (!p) return '';
    const wartosc = String(p[1] || ''), krotka = wartosc.length > 70 ? wartosc.slice(0, 69) + '…' : wartosc;
    return `<span class="male trafienie">${escHtml(p[0])}${krotka ? ': <b>' + escHtml(krotka) + '</b>' : ''}</span>`;
  };
  const wiersz = (atrybut, glowny, reszta, dopisek) =>
    `<button type="button" class="wynik-szukania" ${atrybut}><b>${escHtml(glowny)}</b>`
    + `<span class="male slaby">${reszta}</span>${dopisek || ''}</button>`;
  const czesci = [];
  if (trasy.length) czesci.push('<div class="wyniki-grupa">Trasy</div>' + trasy.map(t => wiersz(
    `data-wynik-trasa="${t.id}"`, napisNrTrasy(t) + (t.nazwa ? ' · ' + t.nazwa : ''),
    [opisTrasyHtml(t), escHtml(etykietaStatusuTrasy(t.status)), t.punktow + ' pkt'].join(' · '))).join(''));
  if (dostawy.length) czesci.push('<div class="wyniki-grupa">Dostawy</div>' + dostawy.map(h => wiersz(
    `data-wynik-trasa="${h.trasa}"`, h.klient_nazwa,
    [h.dokument ? escHtml(h.dokument) : '', h.trasa ? escHtml(napisNrTrasy({ id: h.trasa })) : '', dzienNaEkranie(h.data), statusDostawySzukaj(h.status),
      h.kierowca_imie ? escHtml(h.kierowca_imie) : '',
      h.status === 'oczekuje' && h.kolejnosc ? h.kolejnosc + '. z ' + (h.punktow_trasy || '?') : ''].filter(Boolean).join(' · '),
    trafienie(h))).join(''));
  if (klienci.length) czesci.push('<div class="wyniki-grupa">Klienci</div>' + klienci.map(c => wiersz(
    `data-wynik-klient="${escHtml(c.nazwa)}"`, c.nazwa, escHtml(c.miasto || ''))).join(''));
  return czesci.join('');
}

function podepnijSzukajke() {
  const forma = document.getElementById('gora-szukaj');
  const pole = document.getElementById('gora-szukaj-pole');
  const lista = document.getElementById('gora-szukaj-wyniki');
  const gora = document.querySelector('.gora');
  const przycisk = document.getElementById('btn-szukaj');
  if (!forma || !pole || !lista) return;
  // 17.12 (recenzja Maca): na telefonie (375 px) pełny napis „Szukaj: klient, zamówienie, kierowca, trasa” był ucięty —
  // tam bez „Szukaj:” (pole otwiera lupa, więc wiadomo, co to za pole); na komputerze napis jak dotąd.
  const pelnyNapis = pole.getAttribute('placeholder') || '';
  const waski = window.matchMedia ? window.matchMedia('(max-width:820px)') : null;
  const ustawNapis = () => { pole.placeholder = waski && waski.matches ? 'Klient, zamówienie, kierowca, trasa' : pelnyNapis; };
  ustawNapis();
  if (waski && waski.addEventListener) waski.addEventListener('change', ustawNapis);
  let zegar = null, numer = 0;
  const zamknij = (wyczysc) => {
    clearTimeout(zegar); numer++;
    lista.hidden = true; lista.innerHTML = '';
    if (wyczysc) pole.value = '';
    if (gora) gora.classList.remove('szuka');
    if (przycisk) przycisk.setAttribute('aria-expanded', 'false');
  };
  const szukaj = async () => {
    const fraza = pole.value.trim();
    if (fraza.length < 2) { lista.hidden = true; lista.innerHTML = ''; return; }
    const moj = ++numer;
    lista.hidden = false;
    lista.innerHTML = '<div class="pusto">Szukam…</div>';
    const d = await API.get('/api/szukaj-globalne?q=' + encodeURIComponent(fraza)).catch(() => null);
    if (moj !== numer) return;          // przyszła nowsza fraza albo zamknięto listę
    if (!d) { lista.innerHTML = '<div class="pusto">Nie udało się wyszukać — spróbuj za chwilę.</div>'; return; }
    lista.innerHTML = htmlWynikowSzukania(d)
      + (kontoBiura() ? '<div class="wyniki-stopka"><button type="button" class="maly" data-wynik-pelna>Pełna lista z dowodami i wydrukiem</button></div>' : '');
    lista.querySelectorAll('[data-wynik-trasa]').forEach(b => b.onclick = () => {
      const id = Number(b.dataset.wynikTrasa); zamknij(true); pokazEkran('trasa', { id });
    });
    lista.querySelectorAll('[data-wynik-klient]').forEach(b => b.onclick = () => {
      const nazwa = b.dataset.wynikKlient; zamknij(true); pokazEkran('klienci', { szukaj: nazwa });
    });
    const pelna = lista.querySelector('[data-wynik-pelna]');
    if (pelna) pelna.onclick = () => { zamknij(true); oknoSzukania(fraza); };
  };
  pole.oninput = () => { clearTimeout(zegar); zegar = setTimeout(szukaj, 300); };
  forma.onsubmit = e => {
    e.preventDefault();
    clearTimeout(zegar);
    const pierwszy = lista.querySelector('.wynik-szukania');
    if (pierwszy && !lista.hidden) pierwszy.click(); else szukaj();
  };
  pole.onkeydown = e => {
    if (e.key === 'Escape') { zamknij(true); pole.blur(); }
    else if (e.key === 'ArrowDown') { const p = lista.querySelector('.wynik-szukania'); if (p) { e.preventDefault(); p.focus(); } }
  };
  lista.onkeydown = e => {
    const wszystkie = Array.from(lista.querySelectorAll('.wynik-szukania'));
    const i = wszystkie.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && wszystkie[i + 1]) { e.preventDefault(); wszystkie[i + 1].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (wszystkie[i - 1] || pole).focus(); }
    else if (e.key === 'Escape') { zamknij(true); pole.focus(); }
  };
  document.addEventListener('click', e => {
    if (!forma.contains(e.target) && !(przycisk && przycisk.contains(e.target))) lista.hidden = true;
  });
  pole.onfocus = () => { if (lista.innerHTML) lista.hidden = false; };
  // Telefon: lupa w nagłówku rozwija pole na całą szerokość nagłówka (na komputerze pole jest zawsze widoczne).
  if (przycisk) przycisk.onclick = () => {
    const otwarte = !!gora && gora.classList.toggle('szuka');
    przycisk.setAttribute('aria-expanded', otwarte ? 'true' : 'false');
    if (otwarte) pole.focus(); else zamknij(true);
  };
  // Klawisz „/” (standard UI GK §5, jak w Panelu): komputer — fokus w polu, telefon — rozwija lupę. Nie w polach tekstowych ani w oknach.
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target || {};
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable || document.querySelector('dialog[open], .okno-tlo:not(.ukryty)')) return;
    if (forma.getClientRects().length) { e.preventDefault(); pole.focus(); pole.select(); }
    else if (przycisk && przycisk.getClientRects().length) { e.preventDefault(); przycisk.click(); }
  });
}
