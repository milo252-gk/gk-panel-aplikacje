/* =========================== Dokumenty WZ przy punkcie trasy (decyzje właściciela 14.12.2026, trasy od 15.12) ===========================

   Właściciel: „numery muszą się zgadzać i musimy być ich pewni, bez żadnych ostrzeżeń”; wersja 2 (14.12): przy punkcie może być
   KILKA WZ (np. dwa zamówienia jednego klienta).
   * BIURO przy każdym punkcie u klienta (od 17.12 bez naszych miejsc — właściciel: WZ tylko przy dostawie do klienta) dodaje listę WZ (co najmniej jeden). Od 17.12 (właściciel:
     „wgranie dokumentu WZ jest wymogiem”) każdy nowy WZ to zdjęcie lub skan dokumentu; numer program czyta rozpoznawaniem tekstu Windows
     i podstawia, Spedytor może go poprawić albo zostawić pusty — bez numeru wszędzie „Odczytaj numer na WZ”. Stare wpisy z samym
     numerem zostają ważne. Niepuste numery na trasie są różne. Pojedynczy WZ biuro poprawia albo usuwa. Bez WZ trasa nie wyjeżdża.
   * KIEROWCA (od 16.12, właściciel): przy załadunku WZ nie potwierdza — tylko „Potwierdź załadunek” przy pozycji i jedno zdjęcie
     całego ładunku. U klienta robi zdjęcie KAŻDEGO WZ wydanego klientowi (numer i podpis klienta widoczne; program numeru nie
     sprawdza, odczyt w tle to podpowiedź dla biura) i jedno zdjęcie ładunku, bez podpisu na telefonie. W naszym miejscu — samo
     zdjęcie ładunku. Dawne okno sprawdzania numeru w telefonie (zdjęcie albo wpis) usunięte 16.12; serwer nadal
     przyjmuje zapisy „odczyt”/„wpis” od telefonów ze starszą wersją aplikacji.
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

/* Lista WZ punktu z programu (kierowca: [{id, skrot, zal, roz}], biuro: [{id, numer, …}]). Czysta funkcja. */
function listaWz(p) {
  return p && Array.isArray(p.wz_lista) ? p.wz_lista : [];
}

/* Czego brakuje punktowi w sprawie WZ przed wyjazdem: 'WZ od biura' (biuro nie dodało żadnego WZ) albo '' (jest, albo trasa
   nie podlega zasadom WZ). Zamknięty albo zdjęty punkt — ''. Do 16.12 było jeszcze 'WZ' (potwierdzenie przy załadunku). */
function brakWzPunktu(p, wymagane) {
  if (!wymagane || !p || typeof p !== 'object') return '';
  if (p.status && p.status !== 'oczekuje') return '';
  if (p.nasze) return '';              // 17.12 (właściciel): w naszych miejscach (odbiór towaru) WZ nie jest wymagany
  const lista = listaWz(p);
  if (!lista.length) return 'WZ od biura';
  return '';                           // 16.12: przy załadunku WZ się nie potwierdza (kierowca fotografuje WZ u klienta)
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

/* 21.12 (właściciel, Nr 77): „Zrób ponownie” po cichu zastępowało zdjęcie — kierowca zrobił zdjęcie WZ w polu zdjęcia dostawy
   i zdjęcie ładunku zniknęło. Teraz, gdy w polu jest już zdjęcie, dotknięcie przycisku najpierw pyta („Zastąp” / „Zostaw”);
   aparat otwiera się dopiero po „Zastąp”. `input` siedzi w `label`, więc przechwytujemy kliknięcie etykiety (preventDefault),
   a po zgodzie wołamy input.click() od razu w obsłudze przycisku okna (bez dalszych await) — to nadal gest użytkownika,
   więc Safari na iPhonie otwiera aparat. Okno `potwierdz` jest lokalne — działa bez zasięgu.
   czyJest() — czy w polu jest już zdjęcie; pytanie() — tytuł okna (np. „Zastąpić zdjęcie dostawy?”). */
const OPIS_ZASTAPIENIA = 'Poprzednie zdjęcie zniknie.';
function pytajPrzedZastapieniem(wej, czyJest, pytanie) {
  const etykieta = wej && wej.closest && wej.closest('label');
  if (!etykieta || etykieta.dataset.pytaPrzedZastapieniem) return;
  etykieta.dataset.pytaPrzedZastapieniem = '1';
  etykieta.addEventListener('click', e => {
    if (e.target === wej || !czyJest()) return;      // nasze wej.click() po zgodzie albo pierwsze zdjęcie — bez pytania
    e.preventDefault();
    potwierdz(pytanie(), OPIS_ZASTAPIENIA, { tak: 'Zastąp', nie: 'Zostaw' }).then(tak => { if (tak) wej.click(); });
  });
}

/* Miniatura jednego zdjęcia (bez krzyżyka — „Zrób ponownie” po pytaniu zastępuje zdjęcie). */
function miniaturaJedna(pojemnik, obraz) {
  if (!pojemnik) return;
  pojemnik.innerHTML = obraz ? `<div class="miniatura"><img src="${obraz}" alt=""></div>` : '';
}

/* ------------------------------------------------------------- telefon: punkt trasy (okno „Dostawa” / „Postój”) */

/* Zdjęcia WZ u klienta (właściciel 16.12): po jednym zdjęciu na każdy WZ punktu — WZ wydany klientowi, z widocznym numerem
   i podpisem klienta. Program numeru NIE sprawdza (odczyt w tle jest tylko podpowiedzią dla biura). Każdy WZ ma swój
   przycisk aparatu; nowe zdjęcie zastępuje poprzednie. WZ już sfotografowany (zapis wcześniej) liczy się jako zrobiony. */
const NAPIS_ZDJEC_WZ = 'Zrób zdjęcie każdego WZ wydanego klientowi — tak, żeby było widać numer i podpis klienta.';
function poleZdjecWz(p) {
  const lista = listaWz(p);
  const zdj = {};                      // id WZ → zdjęcie (z tego okna)
  let pole = null;
  const zrobione = d => !!(d.roz || zdj[d.id]);
  const ile = () => lista.filter(zrobione).length;
  const odswiez = () => {
    const licznik = pole && pole.querySelector('#d-wz-licznik');
    if (licznik) licznik.textContent = ile() + ' z ' + lista.length;
  };
  return {
    html: () => `<div class="pole-wz" id="d-wz-blok" style="margin-top:12px">
        <label style="margin-bottom:6px">Zdjęcia WZ <span class="plakietka" id="d-wz-licznik">${ile()} z ${lista.length}</span>
          <span class="slaby">(wymagane — każdy WZ)</span></label>
        <div class="male slaby" style="margin-bottom:6px">${NAPIS_ZDJEC_WZ}</div>
        ${!lista.length ? `<div class="wstega blad" style="margin:0 0 8px">Biuro nie dodało WZ do tego punktu — zadzwoń do biura.</div>` : ''}
        ${lista.filter(d => d.roz).length ? `<ul class="lista-wz">${lista.map((d, i) => d.roz
          ? `<li class="wz-ok">${ikonka('haczyk')}<b>WZ ${i + 1}</b> <span class="slaby">zdjęcie już jest</span></li>` : '').join('')}</ul>` : ''}
        ${lista.map((d, i) => d.roz ? '' : `<div class="pole-wz-zdjecie">${przyciskJednegoZdjecia('d-wz-plik-' + d.id,
          lista.length > 1 ? 'Zdjęcie WZ ' + (i + 1) : 'Zdjęcie WZ')}<div class="miniatury" id="d-wz-min-${d.id}"></div></div>`).join('')}
      </div>`,
    podlacz(korzen, poZdjeciu) {
      pole = korzen;
      lista.forEach((d, i) => {
        const wej = d.roz ? null : pole.querySelector('#d-wz-plik-' + d.id);
        if (!wej) return;
        pytajPrzedZastapieniem(wej, () => !!zdj[d.id], () => 'Zastąpić zdjęcie ' + (lista.length > 1 ? 'WZ ' + (i + 1) : 'WZ') + '?');
        wej.onchange = async () => {
          const plik = wej.files && wej.files[0];
          wej.value = '';
          if (!plik) return;
          try { zdj[d.id] = await zdjecieWz(plik); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
          miniaturaJedna(pole.querySelector('#d-wz-min-' + d.id), zdj[d.id]);
          const napis = wej.closest('label') && wej.closest('label').querySelector('[data-napis-aparatu]');
          if (napis) napis.textContent = 'Zrób ponownie';
          const blok = pole.querySelector('#d-wz-blok');
          if (blok) blok.classList.remove('wz-brak');
          odswiez();
          if (poZdjeciu) poZdjeciu();
        };
      });
    },
    /* Pola zapisu: [{wz, sposob: 'zdjecie', zdjecie}] — tylko nowe zdjęcia z tego okna. */
    potwierdzenia: () => Object.entries(zdj).map(([id, zdjecie]) => ({ wz: Number(id), sposob: 'zdjecie', zdjecie })),
    braki() {
      if (!lista.length) return ['WZ od biura (zadzwoń do biura)'];
      const brak = lista.length - ile();
      return brak ? [lista.length > 1 ? `zdjęcia WZ (${brak} z ${lista.length})` : 'zdjęcia WZ'] : [];
    },
    oznaczBrak() {
      const blok = pole && pole.querySelector('#d-wz-blok');
      if (blok) { blok.classList.add('wz-brak'); if (blok.scrollIntoView) blok.scrollIntoView({ block: 'center' }); }
    },
    po() {
      lista.forEach(d => { if (zdj[d.id] && !d.roz) d.roz = 'zdjęcie'; });
    },
  };
}

/* Wpięcie w oknoDostarczone (kierowca.js). null = stare zasady. Zasady 16.12 (właściciel): u klienta zdjęcie każdego WZ
   (numer i podpis klienta widoczne, program nie sprawdza) i jedno zdjęcie ładunku, bez podpisu na telefonie; w naszym
   miejscu samo zdjęcie ładunku. Zwraca: html pola WZ i pola „Zdjęcie ładunku” (jedno), podłączenie, pola zapisu i braki. */
/* 17.12 (właściciel): stały zestaw wymogów (`zestaw` z kierowca.js zestawKierowcy; null = starszy program — jak dotąd):
   bez „wz” w zestawie nie ma pola zdjęć WZ, bez „zdjecie” zdjęcie dostawy (u klienta) / załadunku (w naszym miejscu) jest
   dobrowolne. Napisy: u klienta „Zdjęcie dostawy”, w naszym miejscu „Zdjęcie załadunku” (słowa właściciela). */
function wzDostawy(p, trasa, zestaw) {
  if (!wzNaTrasie(trasa)) return null;
  const wz = p.nasze || (zestaw && !zestaw.includes('wz')) ? null : poleZdjecWz(p);
  const zdjecieWymagane = !zestaw || zestaw.includes('zdjecie');
  // 21.12: powrót na plac — nic się tu nie ładuje, zdjęcie dobrowolne bez słowa „załadunku”
  const nazwaZdjecia = p.baza_bez_towaru ? 'Zdjęcie' : zestaw ? (p.nasze ? 'Zdjęcie załadunku' : 'Zdjęcie dostawy') : 'Zdjęcie ładunku';
  return {
    htmlWz: () => (wz ? wz.html() : ''),
    htmlLadunku: () => `<label style="margin-top:16px">${nazwaZdjecia} <span class="slaby">(${zdjecieWymagane ? 'wymagane — jedno' : 'nieobowiązkowe — jedno'})</span></label>
      ${przyciskJednegoZdjecia('d-zdjecia', nazwaZdjecia)}
      <div class="miniatury" id="d-miniatury"></div>`,
    podlacz(pole, zdjecia, poZdjeciu) {
      if (wz) wz.podlacz(pole, poZdjeciu);
      const wej = pole.querySelector('#d-zdjecia');
      if (wej) pytajPrzedZastapieniem(wej, () => zdjecia.length > 0, () => 'Zastąpić ' + nazwaZdjecia.toLowerCase() + '?');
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
    /* Dopisuje pole zapisu wz_potwierdzenia (zdjęcia WZ z tego okna). */
    dane(dane) {
      const lista = wz ? wz.potwierdzenia() : [];
      if (lista.length) dane.wz_potwierdzenia = lista;
      return dane;
    },
    /* Twarde braki punktu: u klienta zdjęcie każdego WZ, jedno zdjęcie dostawy / załadunku (według zestawu). Podpisu nie ma (16.12). */
    braki(dane) {
      const b = wz ? wz.braki() : [];
      if (zdjecieWymagane && (!dane.zdjecia || !dane.zdjecia.length)) b.push(zestaw ? nazwaZdjecia.toLowerCase() : 'zdjęcia ładunku');
      return b;
    },
    /* Od 16.12 nic w sprawie WZ nie trzyma „Nie mogę zakończyć” ani „Załadowane wczoraj” (zdjęcie WZ to też zdjęcie —
       zepsuty aparat zwalnia z niego jak ze zdjęcia ładunku). */
    brakNumeru: () => [],
    oznaczBrak: () => { if (wz) wz.oznaczBrak(); },
    po() { if (wz) wz.po(); },
  };
}

/* ------------------------------------------------------------- telefon: Załadunek */

/* Okno pozycji Załadunku na trasie z WZ: płyty, „Zabrane”, notatka, „Załaduję później”. Od 16.12 (właściciel: „przy ładowaniu
   towaru wymagamy tylko zdjęcia ładunku”) bez potwierdzania WZ — WZ kierowca fotografuje u klienta. Zapis: operacja
   kolejki `wz` bez potwierdzeń (program oznacza pozycję jako załadowaną). */
function oknoZaladunkuWz(p, trasa, odswiez) {
  const moznaOdlozyc = !p.zaladowano_o && p.status === 'oczekuje' && !odlozonaNaPozniej(p);
  okno({
    tytul: p.klient_nazwa,
    tresc: `
      <p class="male slaby">${escHtml(p.towar || 'towar nieokreślony')}</p>
      ${odlozonaNaPozniej(p) ? `<div class="wstega info">${ikonka('zegar')}Odłożone na później. Gdy załadujesz, potwierdź załadunek
          — bez tego tej dostawy nie zakończysz.</div>` : ''}
      <p class="male slaby">WZ fotografujesz u klienta — po wydaniu towaru, z podpisem klienta.</p>
      ${moznaOdlozyc ? `<div class="zaladuj-pozniej">
          <button type="button" id="z-pozniej" style="width:100%">${ikonka('zegar')}Załaduję później</button>
          <div class="male slaby" style="margin-top:4px">Ładujesz to w trakcie trasy? Ruszysz bez tej pozycji, a załadunek potwierdzisz
            przy kolejnym ładowaniu.</div></div>` : ''}
      <label class="plaska pole-plyt"><input type="checkbox" id="z-plyty"><span>${TEKST_PLYT}</span></label>
      ${jestCoZabrac(p) ? htmlDoZabrania(p, true) : ''}
      <label style="margin-top:12px">Notatka <span class="slaby">(nieobowiązkowa — zobaczy ją biuro)</span>
        <textarea id="z-notatka" maxlength="300" rows="2" placeholder="np. brak 2 paczek">${escHtml(p.notatka_zaladunku || '')}</textarea></label>`,
    poOtwarciu: pole => {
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
        if (!listaWz(p).length) return komunikat('Biuro nie dodało WZ do tej pozycji. ' + NIE_MASZ_WZ, 'blad');
        const polePlyt = document.getElementById('z-plyty');
        if (polePlyt && !polePlyt.checked) return brakZaznaczenia(polePlyt, 'Zaznacz, że płyty są sprawdzone');
        const poleZabrane = document.getElementById('z-zabrane');
        if (poleZabrane && !poleZabrane.checked) return brakZaznaczenia(poleZabrane, 'Zaznacz „Zabrane”');
        const poleNotatki = document.getElementById('z-notatka');
        const op = { typ: 'wz', przystanek: p.id, czas: czasTeraz(), plyty_sprawdzone: 1, potwierdzenia: [] };
        if (poleZabrane && poleZabrane.checked) Object.assign(op, { zabrane: true, zabrac_odcisk: odciskDoZabrania(p) });
        const notatka = poleNotatki ? poleNotatki.value.trim().slice(0, MAKS_NOTATKA_ZALADUNKU) : '';
        if (poleNotatki && notatka !== String(p.notatka_zaladunku || '')) op.notatka_zaladunku = notatka;
        z();
        await doKolejki(op, 'Załadunek potwierdzony');
        Object.assign(p, { zaladowano_o: op.czas, numer_kierowcy: p.numer_kierowcy || '', zaladunek_zgodny: 1,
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
  if (p.status === 'oczekuje' && listaWz(p).length) {                  // 16.12: załadowana bez potwierdzeń WZ
    Object.assign(p, { zaladowano_o: p.zaladowano_o || o.czas, zaladunek_zgodny: 1, czeka_na_wyslanie: true });
  }
}

/* Trasa z WZ: brak jednego zdjęcia całego ładunku (wyjazd go wymaga, gdy są dostawy do klienta). Czysta funkcja. */
function brakZdjeciaLadunku(trasa) {
  // 18.12 #11: auto załadowane przez magazyn (zdjęcie ładunku zrobił magazyn) — kierowca nie musi robić drugiego.
  if (!wzNaTrasie(trasa) || trasa.ladunek_zdjecie || trasa.zdjecia_ladunku) return false;
  if (trasa.zaladowane && !(Array.isArray(trasa.przystanki) ? trasa.przystanki : [])
      .some(p => p && !p.nasze && p.status === 'oczekuje' && typeof dopisanyPoZaladunku === 'function' && dopisanyPoZaladunku(p, trasa))) return false;
  return (Array.isArray(trasa.przystanki) ? trasa.przystanki : [])
    .some(p => p && !p.nasze && p.status === 'oczekuje' && !(typeof odlozonaNaPozniej === 'function' && odlozonaNaPozniej(p)));
}

/* Załadunek: punkty, do których biuro nie dodało WZ (przed wyjazdem trasa przez to nie ruszy — telefon tego nie naprawi).
   Audyt 18.12: od #16 Załadunek pokazuje też trasę W TOKU (punkt dopisany po wyjeździe) — tam „trasa nie ruszy” było nieprawdą
   (jak „Bez WZ trasa nie wyjedzie” w biurze, wzBlokujeWyjazd). „Po numer” zostało sprzed 17.12 — sam numer nie wystarcza, biuro dodaje WZ. */
function htmlBrakuWzBiura(trasa) {
  if (!wzNaTrasie(trasa)) return '';
  const lista = (Array.isArray(trasa.przystanki) ? trasa.przystanki : []).filter(x => brakWzPunktu(x, true) === 'WZ od biura');
  if (!lista.length) return '';
  const przedWyjazdem = !trasa.status || trasa.status === 'planowana';
  return `<div class="wstega blad" id="z-brak-wz-biura" style="margin-top:10px">${ikonka('ostrzezenie')}Biuro nie dodało WZ:
      <b>${escHtml(lista.map(x => x.klient_nazwa).join(', '))}</b>. Zadzwoń do biura, żeby dodało WZ${przedWyjazdem ? ' — bez tego trasa nie ruszy' : ''}.</div>`;
}

/* ------------------------------------------------------------- biuro: lista WZ punktu i szybkie „+ Odbiór” */

/* 17.12 (właściciel): WZ bez numeru (Spedytor wgrał samo zdjęcie, program nie odczytał numeru) — wszędzie ten napis zamiast numeru,
   zwykłą plakietką, nie alarmem. NAPIS_BEZ_NUMERU w trasy_wz.py. */
const NAPIS_WZ_BEZ_NUMERU = 'Odczytaj numer na WZ';

/* Numer WZ do pokazania: krótki numer bez przedrostka „WZ” albo '' (WZ bez numeru). Czysta funkcja. */
function numerWzBezPrzedrostka(numer) {
  return krotkiWz(String(numer == null ? '' : numer).trim()).replace(/^WZ\s*/i, '').trim();
}

/* „WZ 246/12/26” albo „WZ” + plakietka „Odczytaj numer na WZ” (HTML). */
function htmlNumeruWz(numer) {
  const n = numerWzBezPrzedrostka(numer);
  return n ? `WZ ${escHtml(n)}` : `<span class="plakietka">${escHtml(NAPIS_WZ_BEZ_NUMERU)}</span>`;
}

/* 18.12 (właściciel): WZ Spedytora to KAŻDY plik — zdjęcie, skan, PDF z naszego programu, arkusz. Zdjęcie (JPEG/PNG/WEBP/GIF) zmniejszamy
   jak dotąd i program czyta z niego numer; inny plik (i zdjęcie, którego przeglądarka nie odczyta, np. HEIC) idzie w oryginale, bez
   odczytu numeru, do MAKS_PLIKU_WZ (serwer: MAKS_PLIK_WZ). Czysta funkcja: czy plik z dysku to obraz do zmniejszenia. */
const MAKS_PLIKU_WZ = 15 * 1024 * 1024;
function plikWzToObraz(plik) {
  return /^image\/(jpeg|png|webp|gif)$/i.test(String((plik && plik.type) || ''));
}
function plikNaDataUrl(plik) {
  return new Promise((ok, zle) => {
    const c = new FileReader();
    c.onerror = () => zle(new Error('Nie udało się odczytać pliku — spróbuj jeszcze raz'));
    c.onload = () => ok(String(c.result || ''));
    c.readAsDataURL(plik);
  });
}
/* Kafelek wybranego pliku WZ w oknie (przed zapisem): ikona dokumentu i nazwa — bez odnośnika (plik jeszcze nie jest w programie). */
function kafelekPlikuWz(pojemnik, nazwa, adres) {
  if (!pojemnik) return;
  pojemnik.innerHTML = adres && typeof htmlPlikuWz === 'function' ? htmlPlikuWz(adres, nazwa)
    : `<div class="dowod dowod-plik">${ikonka('dokument', 28)}<span class="nazwa-pliku">${escHtml(nazwa || 'Plik WZ')}</span></div>`;
}

/* Przegląd 18.12 #12: zdanie „Bez WZ trasa nie wyjedzie” tylko tam, gdzie to prawda — trasa jeszcze nie ruszyła i punkt u klienta
   (WZ naszego punktu wyjazdu nie blokuje). Trasa w drodze albo nasz punkt (transport wewnętrzny) — bez tego zdania. Czysta funkcja. */
function wzBlokujeWyjazd(t, p) {
  return !!p && !p.nasze && (!t || !t.status || t.status === 'planowana');
}

/* Okno biura: jeden WZ punktu — dodanie (d brak) albo poprawka. Właściciel 17.12: „wgranie dokumentu WZ jest wymogiem”, numer nie —
   zdjęcie lub skan dokumentu jest wymagane przy nowym WZ; program czyta z niego numer i wpisuje go w pole (Spedytor może poprawić albo
   wpisać sam). Gdy odczyt się nie uda albo rozpoznawanie jest niedostępne, WZ zapisuje się ze zdjęciem i bez numeru — nic nie blokuje
   (w aplikacjach stoi wtedy „Odczytaj numer na WZ”). */
function oknoWzBiura(t, p, d) {
  let zdjecie = null;                  // data-URL: zdjęcie (zmniejszone) albo plik WZ w oryginale (18.12)
  let nazwaPliku = '';                 // nazwa pliku WZ innego niż zdjęcie (idzie do programu jako `nazwa`)
  let odczyty = [];                    // [{numer, znak}] z ostatniego pewnego odczytu
  let wpisanyZOdczytu = '';            // numer, który wstawił program (gdy osoba go nie zmieniła, nowy odczyt go zastępuje)
  const ileJuz = listaWz(p).length;
  okno({
    tytul: (d ? 'Popraw WZ: ' : 'Dodaj WZ: ') + p.klient_nazwa,
    tresc: `
      <p class="male slaby">${d ? 'Dodaj nowe zdjęcie lub plik dokumentu albo popraw numer.' : `Wgraj zdjęcie, skan albo plik WZ (np. PDF z programu) każdego zamówienia tego punktu (jeden lub kilka)${
        ileJuz ? ` — przy punkcie ${ileJuz === 1 ? 'jest już 1 WZ' : `są już ${ileJuz} WZ`}` : ''}.`} Wymagany jest sam dokument — numer możesz
        wpisać, ale nie musisz (ze zdjęcia program odczyta go sam).${wzBlokujeWyjazd(t, p) ? ' Bez WZ trasa nie wyjedzie.' : ''}</p>
      <label class="przycisk-aparatu">${ikonka('dokument')}<span data-napis-aparatu>${escHtml(d ? 'Nowe zdjęcie lub plik WZ' : 'Zdjęcie, skan lub plik WZ')}</span>
        <input type="file" class="ukryty" id="wzb-plik"></label>
      <div class="male slaby" style="margin-top:4px">Zdjęcie, PDF albo inny plik — najwyżej 15 MB.</div>
      <div class="miniatury" id="wzb-miniatura"></div>
      <div id="wzb-stan" role="status" style="display:none;margin-top:8px"></div>
      <label style="margin-top:12px">Numer WZ <span class="slaby">(nieobowiązkowy)</span>
        <input id="wzb-numer" maxlength="60" autocomplete="off" placeholder="program odczyta ze zdjęcia" value="${escHtml(krotkiWz((d && d.numer) || ''))}"></label>
      ${d && (d.zal_o || d.roz_o) ? `<div class="male slaby" style="margin-top:6px">Kierowca już potwierdził ten WZ — zmiana numeru
        zdejmie potwierdzenie.</div>` : ''}`,
    poOtwarciu: pole => {
      const wej = pole.querySelector('#wzb-plik');
      const pNumer = pole.querySelector('#wzb-numer');
      const stan = (rodzaj, tekst) => {
        const s = pole.querySelector('#wzb-stan');
        s.className = 'wstega ' + rodzaj;
        s.style.display = '';
        s.textContent = tekst;
      };
      // Poprawka WZ ze zdjęciem albo plikiem: pokaż zapisany dokument (nowe zdjęcie lub plik go zastąpi).
      if (d && d.plik && typeof tokenDoPlikow === 'function') {
        tokenDoPlikow().then(tok => {
          if (zdjecie || !tok) return;
          if (typeof plikJestObrazem === 'function' && !plikJestObrazem(d.plik)) kafelekPlikuWz(pole.querySelector('#wzb-miniatura'), d.plik_nazwa || 'Plik WZ', adresPliku(d.plik, tok));
          else miniaturaJedna(pole.querySelector('#wzb-miniatura'), adresPliku(d.plik, tok));
        }).catch(() => { /* bez miniatury — numer i tak jest w polu */ });
      }
      wej.onchange = async () => {
        const plik = wej.files && wej.files[0];
        wej.value = '';
        if (!plik) return;
        if (plik.size > MAKS_PLIKU_WZ) { komunikat('Plik WZ jest za duży — najwyżej 15 MB. Zmniejsz go albo zrób zdjęcie dokumentu.', 'blad'); return; }
        const napis = wej.closest('label') && wej.closest('label').querySelector('[data-napis-aparatu]');
        let obraz = null;
        if (plikWzToObraz(plik)) {
          try { obraz = await zdjecieWz(plik); } catch (e) {
            // 21.12: czarne/jednolite zdjęcie nie idzie „w oryginale” jak nieczytelny plik — odmowa, jak u kierowcy.
            if (e && e.ciemne) { komunikat(poLudzku(e), 'blad'); return; }
            obraz = null;
          }
        }
        if (!obraz) {
          // 18.12: PDF, skan, arkusz (albo zdjęcie, którego przeglądarka nie odczyta) — w oryginale, bez odczytu numeru.
          let dane;
          try { dane = await plikNaDataUrl(plik); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
          zdjecie = dane;
          nazwaPliku = String(plik.name || 'Plik WZ').slice(0, 120);
          odczyty = [];
          kafelekPlikuWz(pole.querySelector('#wzb-miniatura'), nazwaPliku);
          if (napis) napis.textContent = 'Zmień plik';
          if (pNumer.value.trim() && pNumer.value.trim() === wpisanyZOdczytu) { pNumer.value = ''; wpisanyZOdczytu = ''; }
          stan('info', 'Plik WZ dodany. Numer program czyta tylko ze zdjęć — wpisz go, jeśli chcesz (nie musisz).');
          return;
        }
        zdjecie = obraz;
        nazwaPliku = '';
        odczyty = [];
        miniaturaJedna(pole.querySelector('#wzb-miniatura'), obraz);
        if (napis) napis.textContent = 'Zrób ponownie';
        stan('info', 'Odczytuję numer ze zdjęcia…');
        const w = await API.post(`/api/przystanki/${p.id}/wz/odczyt`, { zdjecie: obraz }).catch(() => null);
        if (obraz !== zdjecie) return;
        const reczny = pNumer.value.trim() && pNumer.value.trim() !== wpisanyZOdczytu;
        if (!w || w.stan !== 'ok' || !w.numer) {
          // Nie odczytano (niewyraźne, bez numeru, rozpoznawanie niedostępne) — zdjęcie zostaje, zapis nie jest blokowany.
          if (!reczny) { pNumer.value = ''; wpisanyZOdczytu = ''; }
          stan('info', `Nie udało się odczytać numeru — WZ zapisze się ze zdjęciem, a w aplikacjach będzie „${NAPIS_WZ_BEZ_NUMERU}”. `
            + 'Możesz wpisać numer, jeśli chcesz.');
          return;
        }
        odczyty = Array.isArray(w.odczyty) && w.odczyty.length ? w.odczyty : [{ numer: w.numer, znak: w.znak }];
        if (!reczny) { pNumer.value = w.numer; wpisanyZOdczytu = w.numer; }
        stan('ok', 'Odczytano numer — sprawdź go z dokumentem.' + (odczyty.length > 1 ? ' Na zdjęciu są też: '
          + odczyty.slice(1).map(x => x.numer).join(', ') + ' — każdy WZ dodaj osobno.' : ''));
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      ...(d ? [{ napis: 'Usuń WZ', klasa: 'czerwony', klik: async z => {
        if (!await potwierdz('Usunąć WZ?', `${p.klient_nazwa}: ${numerWzBezPrzedrostka(d.numer) ? krotkiWz(d.numer) : 'WZ bez numeru'}.${ileJuz === 1 && wzBlokujeWyjazd(t, p) ? ' To jedyny WZ punktu — bez WZ trasa nie wyjedzie.' : ''}`)) return;
        const w = await sprobuj(() => API.del(`/api/przystanki/${p.id}/wz/${d.id}`), 'WZ usunięty');
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } }] : []),
      { napis: 'Zapisz WZ', ikona: 'haczyk', klasa: 'glowny', klik: async z => {
        const numer = (document.getElementById('wzb-numer') || {}).value.trim();
        if (!d && !zdjecie) { komunikat('Dodaj zdjęcie, skan albo plik WZ — sam numer nie wystarczy', 'blad'); return; }
        if (d && !zdjecie && !d.plik && !numer) { komunikat('Dodaj zdjęcie, skan albo plik WZ', 'blad'); return; }
        if (numer && rdzenWz(numer).length < 4) { komunikat('Wpisz cały numer WZ z dokumentu (np. WZ 246/12/26) albo zostaw pole puste', 'blad'); return; }
        const dane = { numer };
        if (d) dane.wz = d.id;
        if (zdjecie) {
          dane.zdjecie = zdjecie;
          if (nazwaPliku) dane.nazwa = nazwaPliku;               // 18.12: plik WZ (PDF, skan…) — nazwa do pokazania i pobrania
          // Numer z odczytu programu jedzie ze znakiem (oś czasu: „odczytany ze zdjęcia”); wpisany ręcznie — bez znaku.
          const odczyt = numer && odczyty.find(x => rdzenWz(x.numer) === rdzenWz(numer));
          if (odczyt) Object.assign(dane, { znak: odczyt.znak, numer: odczyt.numer });
        }
        const w = await sprobuj(() => API.post(`/api/przystanki/${p.id}/wz`, dane), 'WZ zapisany');
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } },
    ],
  });
}

/* Opis znaczka przy WZ w biurze. Od 16.12 kierowca robi zdjęcie WZ u klienta; odczyt numeru ze zdjęcia to podpowiedź. */
function opisPotwierdzeniaWz(d, nasze) {
  if (d.roz_o) {
    if (d.roz_sposob === 'zdjecie_zgodny') return 'kierowca zrobił zdjęcie u klienta — odczytany numer zgadza się';
    if (d.roz_sposob === 'zdjecie_inny') return 'kierowca zrobił zdjęcie u klienta — odczytano INNY numer, sprawdź zdjęcie';
    if (d.roz_sposob === 'zdjecie') return 'kierowca zrobił zdjęcie u klienta — numeru nie odczytano, sprawdź zdjęcie';
    return 'kierowca potwierdził u klienta';
  }
  return nasze ? 'kierowca potwierdził' : 'kierowca potwierdził przy załadunku';
}

/* ------------------------------------------------------------- WZ od magazynu (transport wewnętrzny, właściciel 17.12)

   Biuro przy NASZYM punkcie zaznacza „Transport wewnętrzny — WZ od magazynu”; magazyn dostaje w GK Produkcja zadanie i dodaje
   WZ (zdjęcie lub plik; numer nieobowiązkowy — 18.12). Program przynosi wynik z Panelu (`wz_magazyn_lista`: numer, kto, zdjęcie WZ i ładunku). Brak WZ
   NIE blokuje wyjazdu — biuro widzi żółte „Czeka na WZ od magazynu”, kierowca ma WZ do wglądu, nic nie potwierdza. */
const NAPIS_CZEKA_WZ_MAGAZYNU = 'Czeka na WZ od magazynu';

/* Lista WZ od magazynu z programu: [{id, numer, kto, kiedy, plik?, plik_nazwa? (18.12: plik WZ), ladunek_plik?, odczyt?}]. Czysta funkcja. */
function listaWzMagazynu(p) {
  return p && Array.isArray(p.wz_magazyn_lista) ? p.wz_magazyn_lista : [];
}

/* 1.53.0 (właściciel 18.12): trasa pojechała, zanim magazyn dołączył WZ w „Załaduj auto” — WZ dodaje Spedytor („+ WZ” przy naszym
   punkcie, także po zamknięciu punktu). Jego WZ z plikiem (zdjęcie, skan, PDF) zdejmuje żółte „Czeka na WZ od magazynu”. Czysta funkcja. */
function wzSpedytoraZPlikiem(p) {
  return listaWz(p).some(d => d && d.plik);
}

/* Punkt czeka na WZ od magazynu: nasz punkt z zaznaczoną opcją, bez WZ (od magazynu ani od Spedytora z plikiem), nie zdjęty z trasy.
   Czysta funkcja. */
function czekaNaWzMagazynu(p) {
  return !!(p && p.nasze && p.wz_magazyn && p.status !== 'odwolany' && !listaWzMagazynu(p).length && !wzSpedytoraZPlikiem(p));
}

/* Przegląd 18.12 #3: trasa już ruszyła (w toku albo zakończona), a WZ od magazynu nie przyszedł — GK Produkcja zamknęła wtedy
   „Załaduj auto” jako nieaktualne (hub: uzgodnij_zaladunek, ta sama reguła statusu trasy), więc magazyn już nic nie dośle. Zamiast
   „Czeka na WZ od magazynu” — „Magazyn nie dołączył WZ — dodaj sam” (żółte: czeka na decyzję biura) i „+ WZ”. Czysta funkcja. */
const NAPIS_MAGAZYN_NIE_DOLACZYL = 'Magazyn nie dołączył WZ — dodaj sam';
function magazynNieDolaczylWz(p, t) {
  return !!(t && (t.status === 'w_toku' || t.status === 'zakonczona') && czekaNaWzMagazynu(p));
}
function plakietkaCzekaWzMagazynu(p, t, zZnacznikiem) {
  const ikonaCzeka = magazynNieDolaczylWz(p, t) ? ikonka('ostrzezenie') : ikonka('klepsydra');
  const napisCzekaEsc = escHtml(magazynNieDolaczylWz(p, t) ? NAPIS_MAGAZYN_NIE_DOLACZYL : NAPIS_CZEKA_WZ_MAGAZYNU);
  return zZnacznikiem
    ? `<span class="plakietka p-uwaga" data-wz-magazyn-czeka="${escHtml(p.id)}">${ikonaCzeka}${napisCzekaEsc}</span>`
    : `<span class="plakietka p-uwaga">${ikonaCzeka}${napisCzekaEsc}</span>`;
}

/* „WZ 1531/12/2026 · od magazynu: Jan Kowalski” (numer krótko; bez numeru — „WZ bez numeru”). Czysta funkcja. */
function opisWzMagazynu(d) {
  const numer = krotkiWz(String((d && d.numer) || '')).replace(/^WZ\s*/i, '').trim();
  return (numer ? 'WZ ' + numer : 'WZ bez numeru') + (d && d.kto ? ' · od magazynu: ' + d.kto : ' · od magazynu');
}

/* Na karcie punktu (biuro): żółta plakietka albo przycisk z numerem i osobą z magazynu. `t` (trasa) — po wyjeździe bez WZ
   plakietka „Magazyn nie dołączył WZ — dodaj sam” (magazynNieDolaczylWz). Czysta funkcja. */
function htmlWzMagazynuWiersza(p, t) {
  if (!p || !p.nasze || !p.wz_magazyn || p.status === 'odwolany') return '';
  const lista = listaWzMagazynu(p);
  if (!lista.length && wzSpedytoraZPlikiem(p)) return '';          // 1.53.0: WZ dodał Spedytor — nie czeka
  if (!lista.length) return plakietkaCzekaWzMagazynu(p, t, true);
  return lista.map(d => `<button type="button" class="maly" data-wz-magazyn="${escHtml(p.id)}" title="Zobacz WZ od magazynu">${
    ikonka('dokument')}${escHtml(opisWzMagazynu(d))}</button>`).join(' ');
}

/* Blok w oknie punktu (biuro i telefon kierowcy): numer, kto z magazynu, zdjęcia WZ i ładunku (wstawZdjeciaWzMagazynu).
   Tylko do wglądu. `t` (trasa) tylko w biurze — kierowca widzi jak dotąd „Czeka na WZ od magazynu”. Czysta funkcja. */
function htmlWzMagazynu(p, t) {
  if (!p || !p.nasze || !p.wz_magazyn || p.status === 'odwolany') return '';
  const lista = listaWzMagazynu(p);
  return `<div class="karta scisla okno-sekcja" id="wz-magazyn-blok">
      <div class="male slaby">${ikonka('dokument')}Transport wewnętrzny — WZ od magazynu</div>
      ${lista.length || wzSpedytoraZPlikiem(p) ? lista.map(d => `<div data-galeria>
        <div><b>${escHtml(opisWzMagazynu(d))}</b>${d.odczyt ? ' <span class="male slaby">(numer odczytany ze zdjęcia)</span>' : ''}</div>
        ${d.kiedy ? `<div class="male slaby">${escHtml(typeof czasNaEkran === 'function' ? czasNaEkran(d.kiedy) : d.kiedy)}</div>` : ''}
        <div class="galeria" data-wz-magazyn-zdjecia="${escHtml(d.id)}"></div></div>`).join('')
          + (lista.length ? '' : '<div class="male slaby">WZ dodał Spedytor — jest na liście WZ punktu.</div>')
        : plakietkaCzekaWzMagazynu(p, t)}
    </div>`;
}

/* Miniatury zdjęć WZ od magazynu w bloku htmlWzMagazynu (adres pliku z tokenem, powiększenie jak dowody). */
async function wstawZdjeciaWzMagazynu(pole, p) {
  const lista = listaWzMagazynu(p).filter(d => d.plik || d.ladunek_plik);
  if (!pole || !lista.length || typeof tokenDoPlikow !== 'function') return;
  let tok;
  try { tok = await tokenDoPlikow(); } catch (e) { return; }     // bez miniatur — numer i tak jest na wierzchu
  lista.forEach(d => {
    const miejsce = pole.querySelector(`[data-wz-magazyn-zdjecia="${d.id}"]`);
    if (!miejsce) return;
    // Przegląd 18.12 #12: każdy kafelek z podpisem pod spodem (jak kafelek pliku WZ) — „WZ od magazynu”, „Zdjęcie ładunku”.
    miejsce.innerHTML = [[d.plik, 'WZ od magazynu'], [d.ladunek_plik, 'Zdjęcie ładunku']].filter(x => x[0]).map(([plik, rodzaj]) => {
      const adres = adresPliku(plik, tok);
      // 18.12: magazyn dodał WZ jako plik (PDF, skan) — kafelek z nazwą zamiast miniatury, dotknięcie otwiera albo pobiera plik.
      if (typeof plikJestObrazem === 'function' && !plikJestObrazem(plik)) return htmlPlikuWz(adres, d.plik_nazwa || 'Plik WZ od magazynu', rodzaj);
      return `<a class="dowod" href="${escHtml(adres)}" target="_blank" rel="noopener" data-powieksz="${escHtml(adres)}"
          data-rodzaj="${escHtml(rodzaj)}" title="${escHtml(rodzaj)}"><img src="${escHtml(adres)}" alt="${escHtml(rodzaj)}" loading="lazy"><span class="podpis-wz">${escHtml(rodzaj)}</span></a>`;
    }).join('');
  });
  if (typeof podepnijPowiekszenia === 'function') podepnijPowiekszenia(pole.querySelector('#wz-magazyn-blok') || pole);
}

/* Okno z karty punktu w biurze (przycisk z numerem WZ od magazynu). */
function oknoWzMagazynu(p, t) {
  okno({
    tytul: 'WZ od magazynu: ' + p.klient_nazwa, ikona: 'fabryka',
    tresc: htmlWzMagazynu(p, t),
    poOtwarciu: pole => { wstawZdjeciaWzMagazynu(pole, p); },
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

/* Wiersz punktu w biurze (trasa od 15.12): każdy WZ jako plakietka (z kropką „kierowca potwierdził”), „+ WZ”. Czysta funkcja. */
/* 18.12 (właściciel): „Kiedy dodaję odbiór z jednej z naszych lokalizacji, nieważne z jakiej, pojawia się plus WZ i plus WZ transport
   wewnętrzny.” Przy NASZYM punkcie (klient = nasza lokalizacja, p.nasze) obok „+ WZ” przycisk „+ WZ transport wewnętrzny” — jeden klik
   ustawia to samo oznaczenie co pole w szczegółach punktu (przystanki.wz_magazyn: od 1.53.0 magazyn dołącza WZ w zadaniu
   „Załaduj auto — Trasa nr … · transport wewnętrzny”). Po włączeniu plakietka „WZ — transport wewnętrzny” i „Wyłącz”. Tylko konto biura przy czekającym punkcie (jak pole
   w szczegółach; serwer egzekwuje to samo w POST /api/przystanki/<id>). Czysta funkcja. */
const NAPIS_WZ_WEWNETRZNY = 'WZ — transport wewnętrzny';
function htmlWzWewnetrznego(p, edycjaPunktu) {
  if (!p || !p.nasze || p.status === 'odwolany') return '';
  const mozna = !!edycjaPunktu && p.status === 'oczekuje';
  if (!p.wz_magazyn) {
    return mozna ? `<button type="button" class="maly" data-wz-wewnetrzny="${escHtml(p.id)}" data-wlacz="1"
      title="Magazyn dostanie w GK Produkcja zadanie i załączy WZ przy załadunku">${ikonka('plus')}WZ transport wewnętrzny</button>` : '';
  }
  return `<span class="plakietka p-nasze" data-wz-wewnetrzny-plakietka="${escHtml(p.id)}">${ikonka('fabryka')}${escHtml(NAPIS_WZ_WEWNETRZNY)}</span>`
    + (mozna ? ` <button type="button" class="maly" data-wz-wewnetrzny="${escHtml(p.id)}" data-wlacz="0"
      title="Wyłącz: magazyn nie będzie załączał WZ przy tym punkcie" aria-label="Wyłącz ${escHtml(NAPIS_WZ_WEWNETRZNY)}">${ikonka('zamknij')}Wyłącz</button>` : '');
}

function htmlWzWiersza(p, admin, edycjaPunktu, t) {
  if (p.status === 'odwolany') return '';
  const lista = listaWz(p);
  const edycja = admin && p.status === 'oczekuje';
  const czesci = lista.map(d => {
    const potw = p.nasze ? d.zal_o : (d.roz_o || d.zal_o);
    const opis = potw ? opisPotwierdzeniaWz(d, p.nasze) : '';
    const inny = d.roz_sposob === 'zdjecie_inny';
    const tresc = `${ikonka('dokument')}${htmlNumeruWz(d.numer)}${potw
      ? ` <span style="color:var(${inny ? '--zolty' : '--zielony'})" title="${escHtml(opis)}">${ikonka(inny ? 'ostrzezenie' : 'haczyk')}</span>` : ''}`;
    return edycja
      ? `<button type="button" class="maly" data-wz-biuro="${p.id}" data-wz="${d.id}" title="Popraw albo usuń WZ">${tresc}</button>`
      : `<span class="dopis">${tresc}</span>`;
  });
  if (edycja) {
    czesci.push(`<button type="button" class="maly${lista.length || p.nasze ? '' : ' czerwony'}" data-wz-biuro="${p.id}">${ikonka('plus')}WZ</button>`);
  } else if (admin && czekaNaWzMagazynu(p)) {
    // 1.53.0 (właściciel 18.12): trasa pojechała bez WZ od magazynu (zadanie „Załaduj auto” nieaktualne) — Spedytor dodaje WZ sam,
    // także gdy punkt jest już zamknięty (serwer: a_wz_biuro_zapisz, tylko nowy WZ naszego punktu z transportem wewnętrznym).
    czesci.push(`<button type="button" class="maly" data-wz-biuro="${p.id}" title="${escHtml(NAPIS_MAGAZYN_NIE_DOLACZYL)}">${ikonka('plus')}WZ</button>`);
  } else if (!lista.length && p.status === 'oczekuje' && !p.nasze) {
    czesci.push(`<span class="dopis" style="color:var(--czerwony)">${ikonka('ostrzezenie')}brak WZ</span>`);
  }
  const wewnetrzny = htmlWzWewnetrznego(p, edycjaPunktu);     // 18.12: „+ WZ transport wewnętrzny” / plakietka i „Wyłącz”
  if (wewnetrzny) czesci.push(wewnetrzny);
  const magazyn = htmlWzMagazynuWiersza(p, t);      // 17.12: WZ od magazynu (nasz punkt) — nie blokuje wyjazdu; 18.12 #3: po wyjeździe „dodaj sam”
  if (magazyn) czesci.unshift(magazyn);
  return czesci.join(' ');
}

/* Zapis oznaczenia z wiersza punktu — ta sama droga co pole w szczegółach (zapisBiura → POST /api/przystanki/<id> z samym kluczem
   wz_magazyn; pozostałe pola punktu serwer zostawia bez zmian). */
async function ustawWzWewnetrzny(t, p, wlacz) {
  const zmiany = { wz_magazyn: wlacz ? 1 : 0 };
  const w = await sprobuj(() => zapisBiura('POST', '/api/przystanki/' + p.id, zmiany, {
    opis: 'punkt ' + (p.klient_nazwa || ''),
    zrodla: ['/api/trasy/' + t.id],
    popraw: (sciezka, d) => {
      if (sciezka !== '/api/trasy/' + t.id || !d || !Array.isArray(d.przystanki)) return;
      wPamieci(d.przystanki, p.id, x => Object.assign(x, zmiany));
    },
  }), wlacz ? 'Magazyn dostanie zadanie WZ' : 'Wyłączono WZ — transport wewnętrzny');
  if (w) pokazEkran('trasa', { id: t.id });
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
    const html = htmlWzWiersza(p, edycjaWz, admin, t);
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
  pole.querySelectorAll('[data-wz-wewnetrzny]').forEach(b => b.onclick = () => {
    const p = (t.przystanki || []).find(x => x.id === Number(b.dataset.wzWewnetrzny));
    if (p && admin) ustawWzWewnetrzny(t, p, b.dataset.wlacz === '1');
  });
  pole.querySelectorAll('[data-wz-magazyn]').forEach(b => b.onclick = () => {
    const p = (t.przystanki || []).find(x => x.id === Number(b.dataset.wzMagazyn));
    if (p) oknoWzMagazynu(p, t);
  });
  if (edycjaWz) {
    const brak = (t.przystanki || []).filter(x => x.status === 'oczekuje' && !x.nasze && !listaWz(x).length).length;   // 17.12: nasze miejsca bez WZ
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
        { punkty: [{ typ: 'lokalizacja', id: l.id }], rodzaj: 'odbior' }), 'Dodano: ' + o.napis);
      if (w) pokazEkran('trasa', { id: t.id });
    };
    dodaj.parentNode.insertBefore(b, miejsce);
  });
}

/* ------------------------------------------------------------- okno „Nowe zasady WZ” (raz na osobę; wersja i treść w trasy_wz.py) */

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
      lista.map(x => `<tr><td>${escHtml(chwilaNaEkranie(x.kiedy))}</td>
        <td>${escHtml(x.imie)}</td><td class="male slaby">${escHtml(x.rola || '')}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="pusto">Jeszcze nikt nie potwierdził.</div>'}`;
  pole.appendChild(karta);
}
