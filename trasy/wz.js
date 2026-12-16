/* =========================== Dokumenty WZ przy punkcie trasy (decyzje właściciela 14.12.2026, trasy od 15.12) ===========================

   Właściciel: „numery muszą się zgadzać i musimy być ich pewni, bez żadnych ostrzeżeń”; wersja 2 (14.12): przy punkcie może być
   KILKA WZ (np. dwa zamówienia jednego klienta).
   * BIURO przy każdym punkcie (dostawa do klienta i nasze miejsce) dodaje listę WZ (co najmniej jeden): zdjęcie dokumentu (serwer
     czyta numer rozpoznawaniem tekstu Windows — przyjmuje TYLKO pewny odczyt; zdjęcie niewyraźne albo bez numeru nie zapisuje się
     jako WZ) albo wpis. Numery na trasie są różne. Pojedynczy WZ biuro poprawia albo usuwa. Bez WZ trasa nie wyjeżdża.
   * KIEROWCA potwierdza KAŻDY WZ — zdjęciem (numer czyta serwer) albo wpisem (telefon porównuje skrót, numerów biura nie widzi):
     przy dostawie do klienta rano na ekranie Załadunek i jeszcze raz u klienta; przy odbiorze w naszym miejscu — przy postoju.
     Do tego jedno zdjęcie całego ładunku, a u klienta podpis. Niezgodny numer = nie da się zamknąć.
   Wszystko tu jest nowe i osobno; w szablony.js, kierowca.js, biuro.js i dowody.js są tylko pojedyncze wpięcia. Działa tylko, gdy
   program przysłał pole trasy `wz_wymagane` (kierowca) albo trasa ma dzień od DZIEN_WZ (biuro) — stara wersja programu albo stara
   trasa = stare zasady. */

const DZIEN_WZ = '2026-12-15';
const ZAMIANY_LITER_WZ = { 'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N', 'Ó': 'O', 'Ś': 'S', 'Ź': 'Z', 'Ż': 'Z' };
const ZAMIANY_ZNAKOW_WZ = { 'O': '0', 'Q': '0', 'I': '1', 'L': '1', '|': '1', '!': '1' };
const NIE_MASZ_WZ = 'Nie masz WZ? Zadzwoń do biura po numer.';

/* Segment numeru między ukośnikami z samych liter (np. „SPNWTN” w „WZ 246/SPNWTN/12/26”) — program go wycina (15.12, Szef
   Sprzedaży; właściciel: „Program sam skraca”). Nie „WZ” i nie same litery mylone z cyframi (O, Q, I, L). Jak
   _segment_literowy() w trasy_wz.py. Czysta funkcja. */
function segmentLiterowyWz(segment) {
  let t = '';
  for (const z of String(segment == null ? '' : segment).trim().toUpperCase()) t += ZAMIANY_LITER_WZ[z] || z;
  if (!t || !/^[A-Z]+$/.test(t) || t === 'WZ') return false;
  return [...t].some(z => !ZAMIANY_ZNAKOW_WZ[z]);
}

/* Numer do pokazania: „WZ 246/SPNWTN/12/26” → „WZ 246/12/26”; numer bez segmentu literowego wraca bez zmian.
   krotki_numer() w trasy_wz.py. Czysta funkcja. */
function krotkiWz(numer) {
  const s = String(numer == null ? '' : numer);
  const czesci = s.split('/');
  if (czesci.length < 3 || !czesci.slice(1, -1).some(segmentLiterowyWz)) return s;
  const srodek = czesci.slice(1, -1).filter(c => !segmentLiterowyWz(c)).map(c => c.trim());
  return [czesci[0].trimEnd(), ...srodek, czesci[czesci.length - 1].trimStart()].join('/');
}

/* Rdzeń sprzed 15.12 (z segmentami literowymi) — rdzen_numeru_stary() w trasy_wz.py: wielkie litery bez ogonków, O→0, I/L→1,
   tylko A–Z i 0–9, bez przedrostka „WZ”. Czysta funkcja. */
function rdzenWzStary(numer) {
  let t = '';
  for (const z of String(numer == null ? '' : numer).toUpperCase()) {
    const l = ZAMIANY_LITER_WZ[z] || z;
    const c = ZAMIANY_ZNAKOW_WZ[l] || l;
    if (/^[A-Z0-9]$/.test(c)) t += c;
  }
  return t.startsWith('WZ') || t.startsWith('W2') ? t.slice(2) : t;
}

/* Rdzeń numeru — rdzen_numeru() w trasy_wz.py: rdzeń krótkiego numeru (bez segmentów literowych). „WZ 123/12/2026”,
   „wz-123-12-2026”, „123/12/2026” i „WZ 123/SPNWTN/12/2026” to jeden dokument. Czysta funkcja. */
function rdzenWz(numer) {
  return rdzenWzStary(krotkiWz(numer));
}

/* Skrót numeru do porównania bez zasięgu — skrot_wz() w trasy_wz.py (pole `skrot_k` od programu). Czysta funkcja. */
function skrotWz(numer) {
  const r = rdzenWz(numer);
  return r ? Skrot.sha256hex('wz:' + r).slice(0, 32) : '';
}

/* Skrót sprzed 15.12 — skrot_wz_stary() w trasy_wz.py (pole `skrot`; tak liczy telefon ze starszą wersją aplikacji). */
function skrotWzStary(numer) {
  const r = rdzenWzStary(numer);
  return r ? Skrot.sha256hex('wz:' + r).slice(0, 32) : '';
}

/* Czy wpisany numer to ten WZ z listy kierowcy. Program od 15.12 przysyła oba skróty: `skrot_k` (krótki rdzeń) i `skrot`
   (stary rachunek); kopia trasy w telefonie sprzed aktualizacji ma tylko `skrot`. Ten sam warunek co ten_sam_numer()
   po stronie programu (nowy ALBO stary rdzeń). Czysta funkcja. */
function wpisPasujeDoWz(d, numer) {
  if (!d) return false;
  const nowy = skrotWz(numer);
  const stary = skrotWzStary(numer);
  return !!((nowy && (d.skrot_k === nowy || d.skrot === nowy)) || (stary && d.skrot === stary));
}

/* Lista WZ punktu z programu (kierowca: [{id, skrot, zal, roz}], biuro: [{id, numer, …}]). Czysta funkcja. */
function listaWz(p) {
  return p && Array.isArray(p.wz_lista) ? p.wz_lista : [];
}

/* Czego brakuje punktowi w sprawie WZ przed wyjazdem: 'WZ od biura' (biuro nie dodało żadnego WZ), 'WZ' (dostawa do klienta
   ma WZ niepotwierdzone przy załadunku), '' (wszystko jest, nasze miejsce — potwierdza się przy postoju — albo trasa nie
   podlega zasadom WZ). Zamknięty albo zdjęty punkt — ''. Czysta funkcja. */
function brakWzPunktu(p, wymagane) {
  if (!wymagane || !p || typeof p !== 'object') return '';
  if (p.status && p.status !== 'oczekuje') return '';
  const lista = listaWz(p);
  if (!lista.length) return 'WZ od biura';
  if (p.nasze) return '';
  return lista.every(d => d.zal) ? '' : 'WZ';
}

/* Ile WZ punktu potwierdzono w fazie ('zal' — załadunek / nasze miejsce, 'roz' — u klienta) i ile ich jest. Czysta funkcja. */
function ileWzPotwierdzonych(p, faza) {
  const lista = listaWz(p);
  return { jest: lista.filter(d => d[faza]).length, wszystkich: lista.length };
}

/* Trasa kierowcy podlega zasadom WZ (pole od programu — stara wersja programu go nie przysyła). */
function wzNaTrasie(trasa) {
  return !!(trasa && trasa.wz_wymagane);
}

/* Trasa w biurze podlega zasadom WZ (dzień trasy). */
function wzTrasyBiura(t) {
  return !!(t && String(t.data || '') >= DZIEN_WZ);
}

/* Zdjęcie dokumentu: większe niż zwykłe (numer ma się dać przeczytać), nadal JPEG. */
function zdjecieWz(plik) {
  return zmniejszZdjecie(plik, 2000, 0.8);
}

/* Przycisk aparatu na JEDNO zdjęcie (bez `multiple`): kolejne zdjęcie zastępuje poprzednie. */
function przyciskJednegoZdjecia(id, napis) {
  return `<label class="przycisk-aparatu">${ikonka('aparat')}<span data-napis-aparatu>${escHtml(napis)}</span>
        <input type="file" class="ukryty" id="${id}" accept="image/*" capture="environment"></label>`;
}

/* Miniatura jednego zdjęcia (bez krzyżyka — „Zrób ponownie” zastępuje zdjęcie). */
function miniaturaJedna(pojemnik, obraz) {
  if (!pojemnik) return;
  pojemnik.innerHTML = obraz ? `<div class="miniatura"><img src="${obraz}" alt=""></div>` : '';
}

/* Dopasowanie wpisanego numeru do WZ punktu (bez zasięgu też): {wz} — ten WZ, {juz} — już potwierdzony, {} — żaden. Czysta funkcja. */
function dopasujWpisWz(lista, numer, faza, potwierdzone) {
  if (!rdzenWz(numer)) return {};
  const pasujace = lista.filter(d => wpisPasujeDoWz(d, numer));
  if (!pasujace.length) return {};
  const wolny = pasujace.find(d => !d[faza] && !potwierdzone[d.id]);
  return wolny ? { wz: wolny } : { juz: pasujace[0] };
}

/* Pole „Dokumenty WZ” w oknie kierowcy (Załadunek, punkt trasy). Kierowca nie wie, który dokument to „pierwszy” u biura —
   każde zdjęcie / wpis program przypisuje do pasującego, jeszcze niepotwierdzonego WZ punktu. Jeden WZ = jedno zdjęcie albo
   jeden numer. faza: 'zal' (załadunek, nasze miejsce) albo 'roz' (u klienta). */
function poleListyWz(p, prefiks, faza) {
  const lista = listaWz(p);
  const potw = {};                     // id WZ → {sposob, numer, znak?, zdjecie?} (nowe, z tego okna)
  let ostatnieZdjecie = null;          // zdjęcie, którego numeru nie odczytano — dołącza się do wpisanego numeru
  const id = s => prefiks + '-wz-' + s;
  let pole = null;
  const el = s => pole && pole.querySelector('#' + id(s));
  const zrobione = d => !!(d[faza] || potw[d.id]);
  const ileZrobionych = () => lista.filter(zrobione).length;
  const stan = (rodzaj, tekst) => {
    const s = el('stan');
    if (!s) return;
    s.className = rodzaj ? 'wstega ' + rodzaj : 'male slaby';
    s.style.display = tekst ? '' : 'none';
    s.innerHTML = tekst || '';
  };
  const htmlListy = () => lista.map((d, i) => {
    const numer = d[faza] || (potw[d.id] && potw[d.id].numer) || '';
    return `<li class="${zrobione(d) ? 'wz-ok' : ''}">${zrobione(d)
      ? `${ikonka('haczyk')}<b>${escHtml(numer || 'WZ zgodny')}</b>${d[faza] ? ' <span class="slaby">potwierdzony</span>' : ''}`
      : `${ikonka('dokument')}<span class="slaby">WZ ${i + 1} — czeka na zdjęcie albo numer</span>`}</li>`;
  }).join('');
  const odswiezListe = () => {
    const ul = el('lista');
    if (ul) ul.innerHTML = htmlListy();
    const licznik = el('licznik');
    if (licznik) licznik.textContent = ileZrobionych() + ' z ' + lista.length;
    const dodaj = el('dodaj');
    if (dodaj) dodaj.hidden = ileZrobionych() >= lista.length;
  };
  const przyjmij = (d, wpis) => {
    potw[d.id] = wpis;
    ostatnieZdjecie = null;
    miniaturaJedna(el('miniatura'), null);
    const blok = el('blok');
    if (blok) blok.classList.remove('wz-brak');
    odswiezListe();
    stan('ok', ikonka('haczyk') + 'Zgodny: <b>' + escHtml(wpis.numer || '') + '</b>' +
      (ileZrobionych() < lista.length ? ` — zostało ${lista.length - ileZrobionych()} WZ.` : ' — komplet WZ.'));
  };
  const pokazWpis = () => {
    const w = el('wpis');
    if (w) w.hidden = false;
  };
  const sprawdzWpis = () => {
    const wej = el('numer');
    const numer = wej ? wej.value.trim() : '';
    if (!numer) return stan('blad', 'Wpisz numer WZ z dokumentu.');
    if (rdzenWz(numer).length < 4) return stan('blad', 'Wpisz cały numer WZ z dokumentu.');
    const w = dopasujWpisWz(lista, numer, faza, potw);
    if (w.juz) return stan('info', 'Ten WZ jest już potwierdzony.');
    if (!w.wz) return stan('blad', ikonka('ostrzezenie') + 'Ten numer nie zgadza się z żadnym WZ tego punktu. Sprawdź dokument. ' + NIE_MASZ_WZ);
    const wpis = { sposob: 'wpis', numer };
    if (ostatnieZdjecie) wpis.zdjecie = ostatnieZdjecie;
    if (wej) wej.value = '';
    przyjmij(w.wz, wpis);
  };
  const sprawdzZdjecie = async zdjecie => {
    if (!navigator.onLine) {
      stan('info', 'Bez zasięgu — wpisz numer WZ z tego dokumentu.');
      pokazWpis();
      return;
    }
    stan('info', 'Sprawdzam numer na zdjęciu…');
    let w = null;
    try {
      w = await Promise.race([
        API.post('/api/wz/sprawdz', { przystanek: p.id, zdjecie }),
        new Promise((_, nie) => setTimeout(() => nie(new Error('czas')), 25000)),
      ]);
    } catch (e) { w = null; }
    if (zdjecie !== ostatnieZdjecie) return;           // w międzyczasie zrobiono nowe zdjęcie
    if (w && w.stan === 'zgodny' && Array.isArray(w.zgodne)) {
      const trafiony = w.zgodne.map(z => ({ z, d: lista.find(d => d.id === z.wz) })).find(x => x.d && !zrobione(x.d));
      if (trafiony) return przyjmij(trafiony.d, { sposob: 'odczyt', znak: trafiony.z.znak, numer: trafiony.z.numer, zdjecie });
      ostatnieZdjecie = null;
      miniaturaJedna(el('miniatura'), null);
      return stan('info', 'Ten WZ jest już potwierdzony — zrób zdjęcie następnego dokumentu.');
    }
    if (!w) stan('info', 'Nie udało się sprawdzić zdjęcia — wpisz numer WZ z tego dokumentu.');
    else stan(w.stan === 'niezgodny' || w.stan === 'brak_biura' ? 'blad' : 'info', escHtml(w.komunikat || 'Wpisz numer WZ z dokumentu.'));
    pokazWpis();
  };
  return {
    html() {
      const wszystkie = lista.length && ileZrobionych() >= lista.length;
      return `<div class="pole-wz" id="${id('blok')}" style="margin-top:12px">
        <label style="margin-bottom:6px">Dokumenty WZ <span class="plakietka" id="${id('licznik')}">${ileZrobionych()} z ${lista.length}</span>
          <span class="slaby">(wymagane — każdy WZ: zdjęcie albo numer)</span></label>
        ${!lista.length ? `<div class="wstega blad" style="margin:0 0 8px">Biuro nie dodało WZ do tego punktu — zadzwoń do biura.</div>` : ''}
        <ul class="lista-wz" id="${id('lista')}">${htmlListy()}</ul>
        <div id="${id('dodaj')}"${wszystkie || !lista.length ? ' hidden' : ''}>
          ${przyciskJednegoZdjecia(id('plik'), 'Zdjęcie WZ')}
          <div class="miniatury" id="${id('miniatura')}"></div>
          <div id="${id('wpis')}" class="wz-wpis"><label>albo numer WZ z dokumentu
              <input id="${id('numer')}" autocapitalize="characters" autocomplete="off" maxlength="60" placeholder="np. WZ 246/12/26"></label>
            <button type="button" class="maly" id="${id('dodaj-wpis')}">${ikonka('haczyk')}Sprawdź numer</button></div>
          <div class="male slaby" style="margin-top:6px">${NIE_MASZ_WZ}</div>
        </div>
        <div id="${id('stan')}" role="status" style="display:none;margin-top:8px"></div>
      </div>`;
    },
    podlacz(korzen) {
      pole = korzen;
      const wej = el('plik');
      if (wej) wej.onchange = async () => {
        const plik = wej.files && wej.files[0];
        wej.value = '';
        if (!plik) return;
        let zdjecie;
        try { zdjecie = await zdjecieWz(plik); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
        ostatnieZdjecie = zdjecie;
        miniaturaJedna(el('miniatura'), zdjecie);
        await sprawdzZdjecie(zdjecie);
      };
      const b = el('dodaj-wpis');
      if (b) b.onclick = sprawdzWpis;
      const n = el('numer');
      if (n) n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); sprawdzWpis(); } };
    },
    /* Nowe potwierdzenia do zapisu: [{wz, sposob, numer?, znak?, zdjecie?}] (numer odczytu nie jedzie — serwer ma znak). */
    potwierdzenia: () => Object.entries(potw).map(([wz, x]) => {
      const e = { wz: Number(wz), sposob: x.sposob };
      if (x.sposob === 'wpis') e.numer = x.numer;
      if (x.znak) e.znak = x.znak;
      if (x.zdjecie) e.zdjecie = x.zdjecie;
      return e;
    }),
    komplet: () => lista.length > 0 && ileZrobionych() >= lista.length,
    numery: () => lista.map(d => d[faza] || (potw[d.id] && potw[d.id].numer) || '').filter(Boolean),
    /* Po zapisie (kopia w telefonie): potwierdzone numery wracają do listy punktu — jak u programu. */
    po() {
      lista.forEach(d => { if (potw[d.id] && !d[faza]) d[faza] = potw[d.id].numer || 'zgodny'; });
    },
    braki() {
      if (!lista.length) return ['WZ od biura (zadzwoń do biura)'];
      const ile = lista.length - ileZrobionych();
      return ile ? [ile === lista.length && ile === 1 ? 'zgodnego WZ' : `zgodnych WZ (${ile} z ${lista.length})`] : [];
    },
    oznaczBrak() {
      const blok = el('blok');
      if (blok) { blok.classList.add('wz-brak'); if (blok.scrollIntoView) blok.scrollIntoView({ block: 'center' }); }
    },
  };
}

/* ------------------------------------------------------------- telefon: punkt trasy (okno „Dostawa” / „Postój”) */

/* Wpięcie w oknoDostarczone (kierowca.js). null = stare zasady. Zwraca: html pola WZ i pola „Zdjęcie ładunku” (jedno),
   podłączenie, pola zapisu i twarde braki (każdy WZ, ładunek, a u klienta podpis). U klienta WZ potwierdza się drugi raz
   (faza 'roz'); w naszym miejscu — raz, przy postoju (faza 'zal'). */
function wzDostawy(p, trasa) {
  if (!wzNaTrasie(trasa)) return null;
  const faza = p.nasze ? 'zal' : 'roz';
  const wz = poleListyWz(p, 'd', faza);
  // Przed wyjazdem dostawa czeka na Załadunek; w trasie WZ poprawiony przez biuro potwierdza się tutaj, u klienta (14.12).
  const bezZaladunku = () => !p.nasze && trasa.status === 'planowana' && listaWz(p).some(d => !d.zal);
  return {
    htmlWz: () => (bezZaladunku() ? `<div class="wstega uwaga" style="margin-top:12px">${ikonka('ostrzezenie')}Ta dostawa nie ma
        potwierdzonych WZ z załadunku — najpierw potwierdź je na ekranie Załadunek.</div>` : '') + wz.html(),
    htmlLadunku: () => `<label style="margin-top:16px">Zdjęcie ładunku <span class="slaby">(wymagane — jedno)</span></label>
      ${przyciskJednegoZdjecia('d-zdjecia', 'Zdjęcie ładunku')}
      <div class="miniatury" id="d-miniatury"></div>`,
    podlacz(pole, zdjecia, poZdjeciu) {
      wz.podlacz(pole);
      const wej = pole.querySelector('#d-zdjecia');
      if (wej) wej.onchange = async () => {
        const plik = wej.files && wej.files[0];
        wej.value = '';
        if (!plik) return;
        try {
          const obraz = await zmniejszZdjecie(plik);
          zdjecia.length = 0;                       // jedno zdjęcie ładunku: nowe zastępuje poprzednie
          zdjecia.push(obraz);
        } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
        miniaturaJedna(pole.querySelector('#d-miniatury'), zdjecia[0]);
        const napis = wej.closest('label') && wej.closest('label').querySelector('[data-napis-aparatu]');
        if (napis) napis.textContent = 'Zrób ponownie';
        if (poZdjeciu) poZdjeciu();
      };
    },
    /* Dopisuje pole zapisu wz_potwierdzenia (tylko zgodne, nowe). */
    dane(dane) {
      const lista = wz.potwierdzenia();
      if (lista.length) dane.wz_potwierdzenia = lista;
      return dane;
    },
    /* Twarde braki punktu (nowe zasady): każdy WZ zgodny, zdjęcie ładunku, u klienta podpis klienta. */
    braki(dane, nasze) {
      const b = this.brakNumeru();
      if (!dane.zdjecia || !dane.zdjecia.length) b.push('zdjęcia ładunku');
      if (!nasze && !dane.podpis) b.push('podpisu klienta');
      return b;
    },
    /* „Nie mogę zakończyć” zwalnia ze zdjęcia ładunku i podpisu, ale NIE z WZ: każdy musi się zgadzać (albo „Nie udało się”).
       `wczoraj` — „Załadowane wczoraj”: rano nie było Załadunku, WZ potwierdzone tutaj liczą się też za załadunek. */
    brakNumeru(wczoraj) {
      const b = wz.braki();
      if (!wczoraj && bezZaladunku()) b.push('WZ potwierdzonych przy załadunku (ekran Załadunek)');
      return b;
    },
    oznaczBrak: () => wz.oznaczBrak(),
    po(p2, wczoraj) {
      wz.po();
      if (wczoraj) listaWz(p2).forEach(d => { if (!d.zal && d.roz) d.zal = d.roz; });
    },
  };
}

/* ------------------------------------------------------------- telefon: Załadunek */

/* Okno pozycji Załadunku na trasie z WZ: każdy WZ (zdjęcie albo numer), płyty, „Zabrane”, notatka, „Załaduję później”.
   Zapis: operacja kolejki `wz` (program sprawdza każdy numer jeszcze raz; niezgodny zapis ląduje w „Odrzuconych”). */
function oknoZaladunkuWz(p, trasa, odswiez) {
  const wz = poleListyWz(p, 'z', 'zal');
  const moznaOdlozyc = !p.zaladowano_o && p.status === 'oczekuje' && !odlozonaNaPozniej(p);
  okno({
    tytul: p.klient_nazwa,
    tresc: `
      <p class="male slaby">${escHtml(p.towar || 'towar nieokreślony')}</p>
      ${odlozonaNaPozniej(p) ? `<div class="wstega info">${ikonka('zegar')}Odłożone na później. Gdy załadujesz, potwierdź każdy WZ
          — bez tego tej dostawy nie zakończysz.</div>` : ''}
      ${wz.html()}
      ${moznaOdlozyc ? `<div class="zaladuj-pozniej">
          <button type="button" id="z-pozniej" style="width:100%">${ikonka('zegar')}Załaduję później</button>
          <div class="male slaby" style="margin-top:4px">Ładujesz to w trakcie trasy? Ruszysz bez tej pozycji, a WZ potwierdzisz
            przy kolejnym ładowaniu.</div></div>` : ''}
      <label class="plaska pole-plyt"><input type="checkbox" id="z-plyty"><span>${TEKST_PLYT}</span></label>
      ${jestCoZabrac(p) ? htmlDoZabrania(p, true) : ''}
      <label style="margin-top:12px">Notatka <span class="slaby">(nieobowiązkowa — zobaczy ją biuro)</span>
        <textarea id="z-notatka" maxlength="300" rows="2" placeholder="np. brak 2 paczek">${escHtml(p.notatka_zaladunku || '')}</textarea></label>`,
    poOtwarciu: pole => {
      wz.podlacz(pole);
      wstawZdjeciaDoZabrania(pole, p);
      const pozniej = pole.querySelector('#z-pozniej');
      if (pozniej) pozniej.onclick = async () => {
        const notatka = (document.getElementById('z-notatka') || {}).value;
        zamknijOkno();
        await zapiszZaladujePozniej(p, trasa, notatka);
        odswiez();
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Potwierdź załadunek', ikona: 'haczyk', klasa: 'zielony', klik: async z => {
        const braki = wz.braki();
        if (braki.length) { wz.oznaczBrak(); return komunikat('Brakuje: ' + braki.join(', ') + '. ' + NIE_MASZ_WZ, 'blad'); }
        const polePlyt = document.getElementById('z-plyty');
        if (polePlyt && !polePlyt.checked) return brakZaznaczenia(polePlyt, 'Zaznacz, że płyty są sprawdzone');
        const poleZabrane = document.getElementById('z-zabrane');
        if (poleZabrane && !poleZabrane.checked) return brakZaznaczenia(poleZabrane, 'Zaznacz „Zabrane”');
        const poleNotatki = document.getElementById('z-notatka');
        const numery = wz.numery().join(', ');
        const op = { typ: 'wz', przystanek: p.id, czas: czasTeraz(), plyty_sprawdzone: 1, potwierdzenia: wz.potwierdzenia() };
        if (poleZabrane && poleZabrane.checked) Object.assign(op, { zabrane: true, zabrac_odcisk: odciskDoZabrania(p) });
        const notatka = poleNotatki ? poleNotatki.value.trim().slice(0, MAKS_NOTATKA_ZALADUNKU) : '';
        if (poleNotatki && notatka !== String(p.notatka_zaladunku || '')) op.notatka_zaladunku = notatka;
        z();
        await doKolejki(op, 'Załadunek potwierdzony — WZ zgodne');
        wz.po();
        Object.assign(p, { zaladowano_o: op.czas, numer_kierowcy: numery || p.numer_kierowcy || '', zaladunek_zgodny: 1,
          zaladunek_zwolniony: 0, plyty_sprawdzone: 1, plyty_sprawdzone_o: op.czas });
        if (op.zabrane && !p.zabrane_o) p.zabrane_o = op.czas;
        if ('notatka_zaladunku' in op) p.notatka_zaladunku = op.notatka_zaladunku;
        if (trasa) await Kolejka.zapamietaj('moja-trasa-' + trasa.data, trasa);
        odswiez();
      } },
    ],
  });
}

/* Kolejka telefonu: zapis `wz` czeka na wysłanie — potwierdzone WZ zostają potwierdzone po odświeżeniu listy (nalozKolejke). */
function nalozWzZKolejki(p, o) {
  const wpisy = Array.isArray(o.potwierdzenia) ? o.potwierdzenia : [];
  listaWz(p).forEach(d => {
    const e = wpisy.find(x => x && x.wz === d.id);
    if (e && !d.zal) d.zal = e.numer || 'zgodny';
  });
  if (p.status === 'oczekuje' && listaWz(p).length && listaWz(p).every(d => d.zal)) {
    Object.assign(p, { zaladowano_o: p.zaladowano_o || o.czas, zaladunek_zgodny: 1, czeka_na_wyslanie: true });
  }
}

/* Trasa z WZ: brak jednego zdjęcia całego ładunku (wyjazd go wymaga, gdy są dostawy do klienta). Czysta funkcja. */
function brakZdjeciaLadunku(trasa) {
  if (!wzNaTrasie(trasa) || trasa.ladunek_zdjecie || trasa.zdjecia_ladunku) return false;
  return (Array.isArray(trasa.przystanki) ? trasa.przystanki : [])
    .some(p => p && !p.nasze && p.status === 'oczekuje' && !(typeof odlozonaNaPozniej === 'function' && odlozonaNaPozniej(p)));
}

/* Załadunek: punkty, do których biuro nie dodało WZ (trasa przez to nie ruszy — telefon tego nie naprawi). */
function htmlBrakuWzBiura(trasa) {
  if (!wzNaTrasie(trasa)) return '';
  const lista = (Array.isArray(trasa.przystanki) ? trasa.przystanki : []).filter(x => brakWzPunktu(x, true) === 'WZ od biura');
  if (!lista.length) return '';
  return `<div class="wstega blad" id="z-brak-wz-biura" style="margin-top:10px">${ikonka('ostrzezenie')}Biuro nie dodało WZ:
      <b>${escHtml(lista.map(x => x.klient_nazwa).join(', '))}</b>. Zadzwoń do biura po numer — bez tego trasa nie ruszy.</div>`;
}

/* ------------------------------------------------------------- biuro: lista WZ punktu i szybkie „+ Odbiór” */

/* Okno biura: jeden WZ punktu — dodanie (d brak) albo poprawka. Zdjęcie zapisuje się tylko z pewnym odczytem numeru
   (znak od programu); niewyraźne zdjęcie i zdjęcie bez numeru — komunikat i nic się nie zapisuje (zostaje wpis ręczny). */
function oknoWzBiura(t, p, d) {
  let zdjecie = null;
  let odczyty = [];                    // [{numer, znak}] z ostatniego pewnego odczytu
  const ileJuz = listaWz(p).length;
  okno({
    tytul: (d ? 'Popraw WZ: ' : 'Dodaj WZ: ') + p.klient_nazwa,
    tresc: `
      <p class="male slaby">${d ? 'Popraw numer albo zrób nowe zdjęcie.' : `Dodaj WZ każdego zamówienia tego punktu (jeden lub kilka)${
        ileJuz ? ` — przy punkcie ${ileJuz === 1 ? 'jest już 1 WZ' : `są już ${ileJuz} WZ`}` : ''}.`} Kierowca musi potwierdzić każdy
        numer z dokumentu — bez WZ trasa nie wyjedzie.</p>
      <label class="przycisk-aparatu">${ikonka('aparat')}<span data-napis-aparatu>Zdjęcie WZ</span>
        <input type="file" class="ukryty" id="wzb-plik" accept="image/*"></label>
      <div class="miniatury" id="wzb-miniatura"></div>
      <div id="wzb-stan" role="status" style="display:none;margin-top:8px"></div>
      <label style="margin-top:12px">Numer WZ
        <input id="wzb-numer" maxlength="60" autocomplete="off" placeholder="np. WZ 246/12/26" value="${escHtml(krotkiWz((d && d.numer) || ''))}"></label>
      ${d && (d.zal_o || d.roz_o) ? `<div class="male slaby" style="margin-top:6px">Kierowca już potwierdził ten WZ — zmiana numeru
        zdejmie potwierdzenie (kierowca potwierdzi jeszcze raz).</div>` : ''}`,
    poOtwarciu: pole => {
      const wej = pole.querySelector('#wzb-plik');
      const stan = (rodzaj, tekst) => {
        const s = pole.querySelector('#wzb-stan');
        s.className = 'wstega ' + rodzaj;
        s.style.display = '';
        s.textContent = tekst;
      };
      const odrzucZdjecie = () => { zdjecie = null; odczyty = []; miniaturaJedna(pole.querySelector('#wzb-miniatura'), null); };
      // Poprawka WZ ze zdjęciem: pokaż zapisane zdjęcie dokumentu (nowe zdjęcie je zastąpi).
      if (d && d.plik && typeof tokenDoPlikow === 'function') {
        tokenDoPlikow().then(tok => {
          if (!zdjecie && tok) miniaturaJedna(pole.querySelector('#wzb-miniatura'), adresPliku(d.plik, tok));
        }).catch(() => { /* bez miniatury — numer i tak jest w polu */ });
      }
      wej.onchange = async () => {
        const plik = wej.files && wej.files[0];
        wej.value = '';
        if (!plik) return;
        let obraz;
        try { obraz = await zdjecieWz(plik); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
        zdjecie = obraz;
        odczyty = [];
        miniaturaJedna(pole.querySelector('#wzb-miniatura'), obraz);
        stan('info', 'Odczytuję numer ze zdjęcia…');
        const w = await sprobuj(() => API.post(`/api/przystanki/${p.id}/wz/odczyt`, { zdjecie: obraz }));
        if (obraz !== zdjecie) return;
        if (!w || w.stan !== 'ok' || !w.numer) {
          // Niewyraźne albo bez numeru: zdjęcie NIE zapisuje się jako WZ (właściciel 14.12) — zostaje wpis ręczny.
          odrzucZdjecie();
          stan(w && w.stan === 'niewyrazne' ? 'blad' : 'info', (w && w.komunikat) || 'Nie udało się odczytać numeru — wpisz go ręcznie');
          pole.querySelector('#wzb-numer').focus();
          return;
        }
        odczyty = Array.isArray(w.odczyty) && w.odczyty.length ? w.odczyty : [{ numer: w.numer, znak: w.znak }];
        pole.querySelector('#wzb-numer').value = w.numer;
        stan('ok', w.komunikat + (odczyty.length > 1 ? ' Na zdjęciu są też: ' + odczyty.slice(1).map(x => x.numer).join(', ')
          + ' — każdy dodaj osobno.' : ''));
        pole.querySelector('#wzb-numer').focus();
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      ...(d ? [{ napis: 'Usuń WZ', klasa: 'czerwony', klik: async z => {
        if (!await potwierdz('Usunąć WZ?', `${p.klient_nazwa}: ${krotkiWz(d.numer)}.${ileJuz === 1 ? ' To jedyny WZ punktu — bez WZ trasa nie wyjedzie.' : ''}`)) return;
        const w = await sprobuj(() => API.del(`/api/przystanki/${p.id}/wz/${d.id}`), 'WZ usunięty');
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } }] : []),
      { napis: 'Zapisz WZ', ikona: 'haczyk', klasa: 'glowny', klik: async z => {
        const numer = (document.getElementById('wzb-numer') || {}).value.trim();
        if (rdzenWz(numer).length < 4) { komunikat('Wpisz cały numer WZ z dokumentu (np. WZ 246/12/26)', 'blad'); return; }
        const dane = { numer };
        if (d) dane.wz = d.id;
        // Zdjęcie jedzie tylko z numerem, który program odczytał (znak); numer zmieniony ręcznie = sam wpis, bez zdjęcia.
        const odczyt = zdjecie && odczyty.find(x => rdzenWz(x.numer) === rdzenWz(numer));
        if (odczyt) Object.assign(dane, { zdjecie, znak: odczyt.znak, numer: odczyt.numer });
        const w = await sprobuj(() => API.post(`/api/przystanki/${p.id}/wz`, dane), 'WZ zapisany');
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } },
    ],
  });
}

/* Wiersz punktu w biurze (trasa od 15.12): każdy WZ jako plakietka (z kropką „kierowca potwierdził”), „+ WZ”. Czysta funkcja. */
function htmlWzWiersza(p, admin) {
  if (p.status === 'odwolany') return '';
  const lista = listaWz(p);
  const edycja = admin && p.status === 'oczekuje';
  const czesci = lista.map(d => {
    const potw = p.nasze ? d.zal_o : (d.roz_o || d.zal_o);
    const opis = potw ? (d.roz_o ? 'kierowca potwierdził u klienta' : p.nasze ? 'kierowca potwierdził' : 'kierowca potwierdził przy załadunku') : '';
    const tresc = `${ikonka('dokument')}WZ ${escHtml(krotkiWz(d.numer).replace(/^WZ\s*/i, ''))}${potw
      ? ` <span style="color:var(--zielony)" title="${escHtml(opis)}">${ikonka('haczyk')}</span>` : ''}`;
    return edycja
      ? `<button type="button" class="maly" data-wz-biuro="${p.id}" data-wz="${d.id}" title="Popraw albo usuń WZ">${tresc}</button>`
      : `<span class="dopis">${tresc}</span>`;
  });
  if (edycja) {
    czesci.push(`<button type="button" class="maly${lista.length ? '' : ' czerwony'}" data-wz-biuro="${p.id}">${ikonka('plus')}WZ</button>`);
  } else if (!lista.length && p.status === 'oczekuje') {
    czesci.push(`<span class="dopis" style="color:var(--czerwony)">${ikonka('ostrzezenie')}brak WZ</span>`);
  }
  return czesci.join(' ');
}

/* Konto „Podgląd” (rola podglad, nie Prezes) wpisuje WZ jak biuro (decyzja właściciela 15.12: „Numer i zdjęcie WZ”) — reszta
   ekranu zostaje tylko do odczytu. Serwer pilnuje tego samego (trasex.py: PODGLAD_WZ). */
function podgladWpisujeWz() {
  // 16.12: Podgląd Spedycji (ekipa sprzedaży) — tak samo, tylko WZ.
  return typeof stan !== 'undefined' && !!stan && !!stan.uz && (stan.uz.rola === 'podglad' || stan.uz.rola === 'podglad_spedytora');
}

function podlaczWzBiura(pole, t, admin) {
  if (!wzTrasyBiura(t)) return;
  const edycjaWz = admin || podgladWpisujeWz();
  (t.przystanki || []).forEach(p => {
    const karta = pole.querySelector(`[data-punkt-karta="${p.id}"] .srodek`);
    const html = htmlWzWiersza(p, edycjaWz);
    if (!karta || !html) return;
    const linia = document.createElement('span');
    linia.className = 'dopisek wz-wiersz';
    linia.innerHTML = html;
    karta.appendChild(linia);
  });
  pole.querySelectorAll('[data-wz-biuro]').forEach(b => b.onclick = () => {
    const p = (t.przystanki || []).find(x => x.id === Number(b.dataset.wzBiuro));
    if (!p) return;
    oknoWzBiura(t, p, b.dataset.wz ? listaWz(p).find(d => d.id === Number(b.dataset.wz)) : null);
  });
  if (edycjaWz) {
    const brak = (t.przystanki || []).filter(x => x.status === 'oczekuje' && !listaWz(x).length).length;
    const lista = pole.querySelector('#tr-lista');
    if (brak && lista && t.status === 'planowana') {
      const w = document.createElement('div');
      w.className = 'wstega blad';
      w.id = 'tr-brak-wz';
      w.style.margin = '0 0 10px';
      w.innerHTML = `${ikonka('ostrzezenie')}Bez WZ: <b>${brak}</b> ${odmiana(brak, 'punkt', 'punkty', 'punktów')}. Kierowca nie wyjedzie, dopóki każdy punkt nie ma co najmniej jednego WZ.`;
      lista.parentNode.insertBefore(w, lista);
    }
  }
}

/* „+ Odbiór SP Wolsztyn”, „+ Odbiór GK Rostarzewo” — szybkie dodanie odbioru w naszym miejscu na końcu trasy (rodzaj „Odbiór”,
   wymóg: zdjęcie). Napisy stałe, jak w oknie „Nowe zasady” (zaakceptowane przez właściciela 14.12); miejsce szukane po nazwie
   albo mieście. Gdy żadne nasze miejsce nie pasuje, przycisku nie ma (inne miejsca firmy — bez przycisku). */
const ODBIORY_NASZE = [
  { napis: 'Odbiór SP Wolsztyn', wzor: /wolsztyn/i },
  { napis: 'Odbiór GK Rostarzewo', wzor: /rostarzew|roztarzew/i },
];

async function wstawPrzyciskiOdbioru(pole, t, admin) {
  if (!admin || t.status === 'zakonczona' || t.status === 'odwolana') return;
  const dodaj = pole.querySelector('#tr-dodaj');
  if (!dodaj) return;
  const miejsce = pole.querySelector('#tr-optymalizuj') || null;
  const lok = (await odswiezLokalizacje() || []).filter(l => l.aktywna !== 0 && l.aktywna !== false);
  ODBIORY_NASZE.forEach(o => {
    const l = lok.find(x => o.wzor.test(String(x.nazwa || '') + ' ' + String(x.miasto || '')));
    if (!l) return;
    const b = document.createElement('button');
    b.className = 'maly';
    b.type = 'button';
    b.dataset.odbior = l.id;
    b.innerHTML = ikonka('plus') + escHtml(o.napis);
    b.onclick = async () => {
      const w = await sprobuj(() => API.post(`/api/trasy/${t.id}/przystanki`,
        { punkty: [{ typ: 'lokalizacja', id: l.id }], rodzaj: 'odbior', wymogi: 'zdjecie' }), 'Dodano: ' + o.napis);
      if (w) pokazEkran('trasa', { id: t.id });
    };
    dodaj.parentNode.insertBefore(b, miejsce);
  });
}

/* ------------------------------------------------------------- okno „Nowe zasady od 15 grudnia” (raz na osobę) */

/* Treść przychodzi z programu (trasy_wz.py: ZASADY — jedno miejsce do poprawek); program pamięta, kto i kiedy potwierdził,
   więc drugie urządzenie tej samej osoby okna już nie pokazuje. Okno blokuje aplikację: własna zasłona nad wszystkim,
   bez krzyżyka, Esc nie zamyka, jedyny przycisk „Rozumiem”. Bez połączenia z programem — okna nie ma (pokaże się przy
   następnym wejściu). */
/* Okno należy do osoby, która była zalogowana, gdy przyszła treść: przy wylogowaniu (pokazLogowanie) i przy wejściu innej
   osoby na tym samym urządzeniu znika — inaczej biuro widziało punkty kierowcy, który był tu wcześniej (zrzut 14.12). */
function zamknijNoweZasady() {
  const stare = document.getElementById('zasady-tlo');
  if (!stare) return;
  if (stare._naKlawisz) document.removeEventListener('keydown', stare._naKlawisz, true);
  stare.remove();
}

function osobaZasad() {
  return (typeof stan !== 'undefined' && stan && stan.uz && stan.uz.id != null) ? String(stan.uz.id) : '';
}

async function pokazNoweZasady() {
  const osoba = osobaZasad();
  const stare = document.getElementById('zasady-tlo');
  if (stare && stare.dataset.osoba === osoba) return;          // to samo okno tej samej osoby już jest
  zamknijNoweZasady();
  let z = null;
  try { z = await API.get('/api/zasady'); } catch (e) { return; }
  if (osobaZasad() !== osoba) return;                          // w międzyczasie zalogował się ktoś inny
  if (!z || !z.pokaz || !Array.isArray(z.punkty) || document.getElementById('zasady-tlo')) return;
  const tlo = document.createElement('div');
  tlo.dataset.osoba = osoba;
  tlo.dataset.rodzaj = z.rodzaj || '';
  tlo.className = 'okno-tlo';
  tlo.id = 'zasady-tlo';
  tlo.style.zIndex = '1200';
  tlo.setAttribute('role', 'dialog');
  tlo.setAttribute('aria-modal', 'true');
  tlo.setAttribute('aria-labelledby', 'zasady-tytul');
  tlo.innerHTML = `<div class="okno" id="zasady-okno">
      <div class="okno-gora"><div class="okno-tytul" id="zasady-tytul">${ikonka('info')}${escHtml(z.tytul || '')}</div></div>
      <div class="okno-tresc"><ul class="lista-zasad">${z.punkty.map(t => `<li>${escHtml(t)}</li>`).join('')}</ul></div>
      <div class="okno-stopka"><button type="button" class="glowny" id="zasady-rozumiem">${ikonka('haczyk')}Rozumiem</button></div>
    </div>`;
  document.body.appendChild(tlo);
  const naKlawisz = e => {          // Esc (i każdy inny skrót okien) nie zamyka tego okna
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); }
  };
  document.addEventListener('keydown', naKlawisz, true);
  tlo._naKlawisz = naKlawisz;
  const przycisk = tlo.querySelector('#zasady-rozumiem');
  przycisk.focus();
  przycisk.onclick = async () => {
    przycisk.disabled = true;
    try {
      await API.post('/api/zasady/rozumiem', { wersja: z.wersja });
    } catch (e) {
      przycisk.disabled = false;
      komunikat('Nie udało się zapisać — sprawdź połączenie i dotknij „Rozumiem” jeszcze raz', 'blad');
      return;
    }
    document.removeEventListener('keydown', naKlawisz, true);
    tlo.remove();
  };
}

/* Administracja → Ludzie (biuro): kto i kiedy potwierdził nowe zasady. */
async function wstawPotwierdzeniaZasad(pole) {
  let w = null;
  try { w = await API.get('/api/zasady/potwierdzenia'); } catch (e) { return; }
  if (!w || !pole.isConnected) return;
  const karta = document.createElement('div');
  karta.className = 'karta';
  karta.id = 'u-zasady';
  const lista = w.potwierdzenia || [];
  karta.innerHTML = `<div class="karta-gora"><h2>Potwierdzili nowe zasady</h2><span class="plakietka">${lista.length}</span></div>
    <p class="male slaby">${escHtml(w.tytul || '')} — każda osoba potwierdza raz („Rozumiem”).</p>
    ${lista.length ? `<div class="tabela-przewijana"><table><thead><tr><th>Data</th><th>Osoba</th><th>Rola</th></tr></thead><tbody>${
      lista.map(x => `<tr><td>${escHtml(polskaData(String(x.kiedy).slice(0, 10)))} ${escHtml(samaGodzina(x.kiedy))}</td>
        <td>${escHtml(x.imie)}</td><td class="male slaby">${escHtml(x.rola || '')}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="pusto">Jeszcze nikt nie potwierdził.</div>'}`;
  pole.appendChild(karta);
}
