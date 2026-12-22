/* Ekrany kierowcy. Wszystko tu ma dzialac jedna reka, w slonecu i bez zasiegu. */

let mojaTrasa = null;
let mapaKierowcy = null;

/* ------------------------------------------------------ pobranie trasy */

/* Którą trasę dnia pokazać na „Moja trasa”: najpierw tę W TOKU (przegląd 18.12 #16: kierowca jechał Nr 3, a ekran pokazywał
   planowaną Nr 1, bo brana była pierwsza niezakończona z listy), potem pierwszą niezakończoną, na końcu pierwszą. Czysta funkcja. */
function czynnaTrasaDnia(moje) {
  return moje.find(x => x.status === 'w_toku') || moje.find(x => x.status !== 'zakonczona') || moje[0];
}

async function wczytajMojaTrase(data, zPamieci) {
  const klucz = 'moja-trasa-' + data;
  // Po wlasnym zapisie nie pytamy serwera. Zapis dopiero leci w tle, wiec
  // serwer odpowiedzialby jeszcze starym stanem i punkt mrugnalby z powrotem
  // na "do zrobienia". To, co mamy w pamieci, jest w tej chwili prawda.
  if (zPamieci && mojaTrasa && mojaTrasa.data === data) return mojaTrasa;
  try {
    const trasy = await API.get('/api/trasy?data=' + data);
    const moje = trasy.filter(t => t.kierowca === stan.uz.id || jestBiuro());
    if (!moje.length) { await Kolejka.zapamietaj(klucz, null); return null; }
    // Kierowca moze miec tego dnia wiecej niz jedna trase — biuro dopisuje
    // nadrobienia zaleglosci. Wczesniej brana byla zawsze PIERWSZA, wiec druga
    // trasa byla dla kierowcy niewidoczna. Bierzemy pierwsza niezakonczona.
    const czynna = czynnaTrasaDnia(moje);
    const pelna = await API.get('/api/trasy/' + czynna.id);
    // Pusta trasa (0 punktów) nie jest „kolejną trasą do zrobienia” — nie pokazujemy jej (recenzja 2026-11-25, D4).
    pelna.inne_trasy_dnia = inneTrasyDnia(moje, czynna);
    // Serwer nie wie jeszcze o zapisach, które czekają w kolejce. Bez tego
    // wejście na ekran w trakcie wysyłki cofałoby ptaszki na "do zrobienia",
    // a kierowca potwierdzałby drugi raz.
    await nalozKolejke(pelna);
    await Kolejka.zapamietaj(klucz, pelna);
    // Zdjęcia „Do zabrania dodatkowo” do pracy bez zasięgu (szablony.js) — w tle, błąd niczego nie psuje.
    if (typeof pobierzZdjeciaDoZabrania === 'function') pobierzZdjeciaDoZabrania(pelna);
    // Reakcja „dopracuj” na zwrot od biura (reakcje-trasy.js); błąd reakcji nigdy nie psuje wczytania trasy.
    if (!jestBiuro() && window.ReakcjeTras) { try { ReakcjeTras.poOdczycie(pelna); } catch (e2) { /* bez reakcji */ } }
    return pelna;
  } catch (e) {
    const kopia = await Kolejka.przypomnij(klucz);
    if (kopia === null || kopia === undefined) throw e;
    // D78: telefon bywa wspólny (logowanie hasłem bez sieci) — trasa z pamięci innego kierowcy to nie „moja trasa”.
    if (!jestBiuro() && kopia.kierowca !== undefined && kopia.kierowca !== null && stan.uz && String(kopia.kierowca) !== String(stan.uz.id)) throw e;
    komunikat(stan.sesjaWygasla ? 'Sesja wygasła — pokazuję trasę z pamięci telefonu'
      : 'Brak sieci — pokazuję trasę z pamięci telefonu');
    await nalozKolejke(kopia);
    return kopia;
  }
}

/* „Masz dziś jeszcze N tras” (audyt 22.12, A3): tylko trasy, które są jeszcze do zrobienia (planowana, w toku) — zakończona
   i odwołana nie czekają na kierowcę. Pusta trasa (0 punktów) też nie (recenzja 2026-11-25, D4). Kształt wpisu bez zmian. */
function inneTrasyDnia(trasy, czynna) {
  return (trasy || []).filter(x => x.id !== czynna.id && (x.ile || 0) > 0 && x.status !== 'zakonczona' && x.status !== 'odwolana')
    .map(x => ({ id: x.id, nazwa: x.nazwa, status: x.status, ile: x.ile }));
}

/* D78 (właściciel 2026-10-19: „tracąc internet nic nie przerywasz”): trasa na JUTRO pobrana z wyprzedzeniem — przy
   każdej synchronizacji (co 25 s, najwyżej raz na 15 min), gdy biuro już ją ułożyło. Dawniej pierwsze otwarcie nowego
   dnia bez zasięgu (garaż, trasa w polu) kończyło się „Nie udało się wczytać” — trasy dnia w telefonie jeszcze nie było.
   Tylko kierowca i tylko z sesją (nie w trybie bez połączenia). Trasa usunięta przez biuro znika też z telefonu. */
let jutroPobrano = 0;
/* Drogi płatne u kierowcy (14.12.2026): domyślnie trasa jedzie drogami darmowymi; odcinek płatny (wybrany ręcznie przez biuro
   albo gdy drogi bez opłat nie ma) — wyraźna wstęga z kilometrami. platne_km = ostatnie sprawdzenie biura (null = nie sprawdzano).
   Starszy serwer nie ma drogi_platne — nic nie pokazujemy. */
function napisDrogKierowcy(t) {
  if (!t || t.drogi_platne == null) return '';
  const km = Number(t.platne_km);
  if (t.platne_km != null && km > 0) {
    return `<div class="wstega uwaga" style="margin:4px 0 10px">${ikonka('ostrzezenie')}Uwaga: trasa z odcinkiem płatnym (${
      String(Math.round(km * 10) / 10).replace('.', ',')} km)</div>`;
  }
  if (Number(t.drogi_platne) === 1 && t.platne_km == null) return '<div class="male slaby">Trasa może prowadzić drogami płatnymi.</div>';
  return `<div class="male slaby">Trasa drogami darmowymi${Number(t.drogi_platne) === 1 ? ''
    : ' — w Google Maps: Opcje trasy → Unikaj płatnych dróg'}.</div>`;
}

function dataJutra(teraz) {
  const d = new Date(teraz === undefined ? Date.now() : teraz);
  d.setDate(d.getDate() + 1);
  return dataLokalna(d);
}
async function pobierzTraseNaJutro(wymus) {
  if (!stan.uz || !stan.token || stan.trybOffline || jestBiuro() || tylkoSprzedaz() || !navigator.onLine) return null;
  if (!wymus && Date.now() - jutroPobrano < 15 * 60000) return null;
  jutroPobrano = Date.now();
  const data = dataJutra();
  try {
    const trasy = (await API.get('/api/trasy?data=' + data)).filter(t => String(t.kierowca) === String(stan.uz.id));
    const klucz = 'moja-trasa-' + data;
    if (!trasy.length) { await Kolejka.zapamietaj(klucz, null); return null; }
    const czynna = czynnaTrasaDnia(trasy);           // ta sama reguła co dziś (#16) — kopia jutra pasuje do ekranu
    const pelna = await API.get('/api/trasy/' + czynna.id);
    pelna.inne_trasy_dnia = inneTrasyDnia(trasy, czynna);
    await Kolejka.zapamietaj(klucz, pelna);
    if (typeof pobierzZdjeciaDoZabrania === 'function') pobierzZdjeciaDoZabrania(pelna);
    return pelna;
  } catch (e) {
    jutroPobrano = Date.now() - 13 * 60000;   // program nie odpowiada — znowu za 2 minuty
    return null;
  }
}

/* Nakłada na trasę z serwera to, co czeka jeszcze w kolejce telefonu.

   Musi obejmować KAŻDY typ operacji, który zmienia to, co widać na ekranie.
   Wcześniej brało tylko dostawy, więc potwierdzenia załadunku zrobione bez
   zasięgu znikały przy pierwszym odświeżeniu listy — kierowca widział znowu
   „0 z 3" i robił wszystko drugi raz. */
async function nalozKolejke(trasa) {
  const wszystkie = (await Kolejka.lista()).filter(o => !stan.uz || o.uzytkownik === stan.uz.id);
  // Uwaga zgłoszona bez zasięgu ma być na liście od razu, nie dopiero po wysłaniu (serwer da ją sam, bez dubla).
  const uwagi = wszystkie.filter(o => o.typ === 'uwaga_trasy' && o.trasa === trasa.id);
  if (uwagi.length) {
    trasa.uwagi_trasy = (trasa.uwagi_trasy || []).filter(u => !u.czeka_na_wyslanie).concat(uwagi.map(o => ({
      id: 'k-' + o.uuid, powod: o.powod, powod_nazwa: nazwaPowoduUwagi(o.powod), notatka: o.notatka || '',
      czas_serwera: (o.czas || '').replace('T', ' '), czeka_na_wyslanie: true,
    })));
  }
  const czekajace = wszystkie.filter(o => o.typ === 'dostawa' || o.typ === 'zaladunek' || o.typ === 'zaladunek_pozniej' || o.typ === 'wz');
  if (!czekajace.length) return trasa;
  const wgId = Object.fromEntries(trasa.przystanki.map(p => [p.id, p]));
  for (const o of czekajace) {
    const p = wgId[o.przystanek];
    if (!p) continue;
    // „Załaduję później” (10.12) zrobione bez zasięgu: pozycja ma być odłożona także po odświeżeniu listy — inaczej wracałaby
    // na „bez numeru” i blokowała wyjazd. Pozycja już załadowana (zapis załadunku był wcześniej w kolejce) zostaje załadowana.
    if (o.typ === 'wz') {             // potwierdzenia WZ z Załadunku czekają na wysłanie (15.12, web/wz.js)
      if (typeof nalozWzZKolejki === 'function') nalozWzZKolejki(p, o);
      continue;
    }
    if (o.typ === 'zaladunek_pozniej') {
      if (!p.zaladowano_o && p.status === 'oczekuje') {
        Object.assign(p, { zaladuje_pozniej_o: p.zaladuje_pozniej_o || o.czas, czeka_na_wyslanie: true });
      }
      if (typeof o.notatka_zaladunku === 'string') p.notatka_zaladunku = o.notatka_zaladunku;
      continue;
    }
    if (o.typ === 'zaladunek') {
      // G2 (9.12): „Zabrane” zaznaczone przy innej treści „Do zabrania”, niż jest teraz (biuro ją zmieniło) — program go nie
      // przyjmie, więc ekran też nie udaje zaznaczenia. Zapis bez odcisku (sprzed 9.12) — jak dotąd.
      const zabraneAktualne = o.zabrane && (!o.zabrac_odcisk || o.zabrac_odcisk === odciskDoZabrania(p));
      // Samo „Zabrane” (pozycja miała już numer) — nie rusza numeru ani zgodności, tylko zaznaczenie. Gdy numeru już nie ma
      // (biuro przeniosło punkt, załadunek wyzerowany), program zapis pomija (G2, 9.12) — ekran też niczego nie dokłada.
      if (o.tylko_zabrane) {
        if (p.zaladowano_o && zabraneAktualne && !p.zabrane_o) Object.assign(p, { zabrane_o: o.czas, czeka_na_wyslanie: true });
        continue;
      }
      // Potwierdzenie płyt i „Zabrane” jadą w tym samym zapisie co numer (pola opcjonalne) — bez tego pozycja
      // po odświeżeniu wracałaby na „do zrobienia”, a kierowca zaznaczałby drugi raz.
      if (o.plyty_sprawdzone === 1 || o.plyty_sprawdzone === 0) {
        Object.assign(p, { plyty_sprawdzone: o.plyty_sprawdzone, plyty_sprawdzone_o: o.czas });
      }
      if (zabraneAktualne && !p.zabrane_o) p.zabrane_o = o.czas;
      if (typeof o.notatka_zaladunku === 'string') p.notatka_zaladunku = o.notatka_zaladunku;     // notatka pozycji (10.12)
      Object.assign(p, {
        zaladowano_o: o.czas,
        numer_kierowcy: o.numer || '',
        // Zgodność liczy serwer, ale do czasu synchronizacji pokazujemy to,
        // co telefon policzył pod rampą — inaczej ekran kłamałby na czerwono.
        zaladunek_zgodny: (!p.dokument_skrot
          || Skrot.numeru(o.numer) === p.dokument_skrot) ? 1 : 0,
        // Zdjęcie przy pozycji jest nieobowiązkowe (UI etap 2) i bywa ich kilka.
        ile_zalacznikow: (p.ile_zalacznikow || 0)
          + ((o.zdjecia || []).length || (o.zdjecie ? 1 : 0)),
        czeka_na_wyslanie: true,
      });
      continue;
    }
    Object.assign(p, {
      status: o.status,
      powod: o.powod || '',
      notatka: o.notatka || '',
      odebral: o.odebral || '',
      zamkniete_o: o.status === 'oczekuje' ? null : o.czas,
      ile_zalacznikow: (o.podpis ? 1 : 0) + ((o.zdjecia || []).length),
      czeka_na_wyslanie: true,
    });
    if (o.status === 'dostarczone' && [0, 1, 2].includes(o.plyty_sprawdzone)) {
      Object.assign(p, { plyty_sprawdzone: o.plyty_sprawdzone, plyty_sprawdzone_o: o.czas });
    }
  }
  przeliczLicznik(trasa);
  return trasa;
}

function przeliczLicznik(trasa) {
  const odwolane = trasa.przystanki.filter(p => p.status === 'odwolany').length;
  trasa.licznik = {
    wszystkie: trasa.przystanki.length - odwolane,
    dostarczone: trasa.przystanki.filter(p => p.status === 'dostarczone').length,
    nieudane: trasa.przystanki.filter(p => p.status === 'nieudane').length,
    odwolane,
  };
}

/* ------------------------------------------------------------ rysowanie */

/* Który punkt jest teraz. Czysta funkcja, żeby dało się ją sprawdzić testem:
   pierwszy niezamknięty punkt trasy, z pominięciem zdjętych z trasy. */
function nastepnyPrzystanek(trasa) {
  const lista = (trasa && trasa.przystanki) || [];
  return lista.find(p => p.status === 'oczekuje') || null;
}

/* Rodzaj czynności i wymogi w NASZYM punkcie ustawia biuro. Puste = zwykły postój (jak dotąd). */
/* Powody uwagi z trasy (te same kody co POWODY_UWAG_TRASY w trasex.py; nazwy po polsku — słownik Tras). */
const POWODY_UWAG_TRASY = [
  ['objazd', 'Objazd'], ['dlugi_zaladunek', 'Długi załadunek lub rozładunek'],
  ['awaria', 'Awaria'], ['korek', 'Korek'], ['inne', 'Inne'],
];
function nazwaPowoduUwagi(kod) {
  const w = POWODY_UWAG_TRASY.find(x => x[0] === kod);
  return w ? w[1] : kod;
}

const NAPISY_RODZAJU = { dostawa: 'Dostawa', odbior: 'Odbiór', oba: 'Dostawa i odbiór' };
/* Od 2026-11-25 wymogi (domyślnie zdjęcie i notatka) ma każdy punkt, nie tylko nasz. Miękko: ostrzeżenie przy zapisie, bez blokady. */
/* Właściciel 2026-12-09: „Kto odebrał” nie jest już wymogiem. Punkt zapisany wcześniej (albo trasa z pamięci telefonu
   sprzed tej zmiany) może go jeszcze mieć — telefon go nie wymaga ani o niego nie pyta. 2026-12-10: „Numer zamówienia”
   (kod `dokument`) wraca, jak było przed 9.12 — kierowca wpisuje go w naszym miejscu, gdy biuro o to prosi.
   Podpis u klienta to „podpis klienta”, w naszym miejscu „podpis” (właściciel 10.12). */
const WYMOGI_WYCOFANE = ['odebral'];
const ETYKIETY_WYMOGOW = { podpis: 'podpis', zdjecie: 'zdjęcie', notatka: 'notatka', dokument: 'numer zamówienia' };
/* Stałe wymogi dla kierowcy (właściciel 17.12): program przysyła z trasą `wymogi_kierowcy` ({klient, nasze}) — dwa zestawy
   wspólne dla wszystkich punktów, bez podpisu i numeru zamówienia; domyślnie u klienta zdjęcie WZ i zdjęcie dostawy, w naszym
   miejscu zdjęcie załadunku. Wymogi zapisane w punkcie wtedy nic nie robią. null = starszy program (liczy się jak dotąd).
   Czysta funkcja: punkt i trasa. Serwer liczy to samo (braki_zestawu i wz_przy_dostawie w trasex.py). */
function zestawKierowcy(p, trasa) {
  const z = trasa && trasa.wymogi_kierowcy;
  if (!p || !z || typeof z !== 'object') return null;
  if (p.baza_bez_towaru) return [];      // 21.12: powrót na plac (punkt bazy bez towaru) — bez zdjęcia i notatki
  const lista = z[p.nasze ? 'nasze' : 'klient'];
  return Array.isArray(lista) ? lista.filter(w => ['wz', 'zdjecie', 'notatka'].includes(w) && !(p.nasze && w === 'wz')) : [];
}
/* Co kierowca oddaje przy punkcie — po ludzku (okno punktu). */
function napisZestawu(p, lista) {
  const n = { wz: 'zdjęcie WZ', zdjecie: p && p.nasze ? 'zdjęcie załadunku' : 'zdjęcie dostawy', notatka: 'notatka' };
  return (lista || []).map(w => n[w] || ETYKIETY_WYMOGOW[w] || w).join(', ');
}
function wymogiPunktu(p) {
  const zestaw = typeof zestawKierowcy === 'function' ? zestawKierowcy(p, typeof mojaTrasa !== 'undefined' ? mojaTrasa : null) : null;
  if (zestaw) return zestaw.filter(w => w !== 'wz');      // zdjęcie WZ zbiera pole WZ (wz.js), nie lista wymogów
  if (p && p.baza_bez_towaru) return [];                  // 21.12: także starszy program (wymogi zapisane w punkcie)
  // Numer zamówienia kierowca wpisuje tylko w naszym miejscu (u klienta wpisuje go biuro i pola w telefonie nie ma) —
  // flaga przy kliencie (np. stary wiersz) nie może blokować zakończenia dostawy, której nie da się spełnić.
  return p ? String(p.wymogi || '').split(',')
    .filter(w => w && !WYMOGI_WYCOFANE.includes(w) && (w !== 'dokument' || !!p.nasze)) : [];
}

/* T-05 (wybór właściciela 12.12.2026): kierowca w trasie widzi od razu NASTĘPNY PUNKT z dużymi przyciskami — nie szuka go
   na liście i nie otwiera okna, żeby ruszyć nawigację, zadzwonić albo zamknąć dostawę. Dane z tej samej kopii trasy co lista
   (działa bez zasięgu); „Nawiguj” i „Zadzwoń” to te same odnośniki co w oknie punktu, „Dostarczone” otwiera to samo okno
   dowodów. Karta jest tylko w trasie rozpoczętej — przed wyjazdem pierwszą czynnością jest „Rozpocznij…”. Lista punktów
   niżej zostaje bez zmian („Nie udało się”, uwagi i reszta są w oknie punktu, jak dotąd). */
function kartaNastepnegoPunktu(trasa) {
  if (!trasa || trasa.status !== 'w_toku') return '';
  const p = nastepnyPrzystanek(trasa);
  if (!p) return '';
  const lista = trasa.przystanki || [];
  const dopiski = [];
  if (p.okno_od || p.okno_do) dopiski.push(ikonka('zegar') + escHtml(p.okno_od || '…') + '–' + escHtml(p.okno_do || '…'));
  if (p.towar) dopiski.push(ikonka('paczka') + escHtml(p.towar));
  if (p.dokument && !p.nasze) dopiski.push(ikonka('raporty') + escHtml(p.dokument));
  if (p.uwagi) dopiski.push(ikonka('notatka') + escHtml(p.uwagi));
  const tel = String(p.telefon || '').replace(/\s/g, '');
  return `<div class="karta scisla nastepny-punkt" id="nastepny-punkt" data-punkt="${escHtml(p.id)}">
        <div class="np-naglowek">Następny punkt · ${lista.indexOf(p) + 1} z ${lista.length}</div>
        <button type="button" class="np-nazwa" id="np-szczegoly" title="Szczegóły punktu">${p.nasze ? ikonka('fabryka') : ''}${escHtml(p.klient_nazwa)}</button>
        <div class="np-adres">${adresHtml(p) || '<i>brak adresu</i>'}</div>
        ${dopiski.length ? `<div class="dopiski np-dopiski">${dopiski.map(d => `<span class="dopis">${d}</span>`).join('')}</div>` : ''}
        <div class="np-przyciski${tel ? '' : ' np-bez-telefonu'}">
          <a class="np-odnosnik" id="np-nawiguj" href="${linkNawigacji(p)}" target="_blank" rel="noopener">${ikonka('mapa')}Nawiguj</a>
          ${tel ? `<a class="np-odnosnik" id="np-zadzwon" href="tel:${escHtml(tel)}">${ikonka('telefon-sluchawka')}Zadzwoń</a>` : ''}
          <button type="button" class="glowny" id="np-dostarczone">${ikonka('haczyk')}${p.nasze ? 'Załatwione' : 'Dostarczone'}</button>
        </div>
      </div>`;
}

function kartaPrzystanku(p, numer, klikalny, nastepny) {
  const okno = (p.okno_od || p.okno_do)
    ? `<span class="plakietka p-planowana">${ikonka('zegar')}${escHtml(p.okno_od || '…')}–${escHtml(p.okno_do || '…')}</span>` : '';
  // Nasze miejsce (doładunek w magazynie) to nie dostawa do odbiorcy — kierowca
  // musi to poznać z odległości ramienia, więc dostaje trzy sygnały naraz:
  // inny pasek, plakietkę „NASZE" i inne słowa statusu.
  const nasze = !!p.nasze;
  // Słownik kolorów 16.12 (§1b): zielony dopiero po zatwierdzeniu przez biuro. Dostawa zamknięta w telefonie, ale jeszcze
  // niewysłana albo czekająca na biuro, jest żółta — tak samo, jak biuro widzi ją u siebie („do zatwierdzenia”).
  const czekaNaBiuro = p.status === 'dostarczone' && !!(p.do_przyjecia || p.czeka_na_wyslanie);
  const plakietka = nastepny
    ? ('<span class="plakietka p-nastepny">' + ikonka('strzalka-prawo') + 'Następny</span>')   // §1d.2 (16.12): bez wersalików
    : p.status === 'dostarczone' && czekaNaBiuro
    ? `<span class="plakietka p-uwaga">${nasze ? 'Załatwione' : 'Dostarczone'}</span>`
    : p.status === 'dostarczone'
    ? `<span class="plakietka p-dostarczone">${ikonka('haczyk')}${nasze ? 'Załatwione' : 'Dostarczone'}</span>`
    : p.status === 'nieudane'
      ? ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'Nieudane</span>')
      : p.status === 'odwolany'
        ? '<span class="plakietka p-odwolany">Zdjęte z trasy</span>'
        : `<span class="plakietka p-oczekuje">${nasze ? 'Do odwiedzenia' : 'Do zrobienia'}</span>`;
  const dopiski = [];
  if (p.towar) dopiski.push(ikonka('paczka') + escHtml(p.towar));
  if (p.dokument && !nasze) dopiski.push(ikonka('raporty') + escHtml(p.dokument));
  if (p.uwagi) dopiski.push(ikonka('notatka') + escHtml(p.uwagi));
  // „Do zabrania dodatkowo” od biura (2026-12-07): widać na karcie także po wyjeździe; pogrubione, dopóki nie ma „Zabrane”.
  if (!nasze && p.status !== 'odwolany' && typeof jestCoZabrac === 'function' && jestCoZabrac(p)) {
    const opisZabrania = String(p.zabrac_opis || '').trim();
    dopiski.push(`<span${p.zabrane_o ? '' : ' class="do-zabrania-czeka"'}>${ikonka('paczka')}do zabrania: ${
      escHtml(opisZabrania ? (opisZabrania.length > 90 ? opisZabrania.slice(0, 90) + '…' : opisZabrania) : 'patrz zdjęcie')}${
      p.zabrane_o ? ' — zabrane' : ''}</span>`);
  }
  // „Załaduję później” i notatka pozycji (10.12): widać od razu, której dostawy jeszcze nie ma w aucie.
  if (!nasze && typeof odlozonaNaPozniej === 'function' && odlozonaNaPozniej(p)) {
    dopiski.push('<span class="do-zabrania-czeka">' + ikonka('zegar') + 'załadujesz później</span>');
  }
  if (!nasze && p.notatka_zaladunku && p.status !== 'odwolany') dopiski.push(ikonka('notatka') + 'załadunek: ' + escHtml(p.notatka_zaladunku));
  if (p.status === 'oczekuje' && p.zwrot_powod) dopiski.push(('<span style="color:var(--czerwony)">' + ikonka('cofnij') + 'biuro zwróciło: ') + escHtml(p.zwrot_powod) + '</span>');
  if (p.status === 'nieudane' && p.powod) dopiski.push(ikonka('ostrzezenie') + escHtml(p.powod));
  if (p.status !== 'oczekuje' && p.zamkniete_o) dopiski.push(ikonka('zegar') + samaGodzina(p.zamkniete_o));
  // Godzina w spanie z numerem punktu: ETA.pilnuj() podmienia ją co minutę bez przerysowania ekranu.
  if (p.eta && p.status === 'oczekuje') dopiski.push(`<span data-eta-trasa="${escHtml(p.trasa)}" data-eta-punkt="${escHtml(p.id)}">${ETA.opis(p)}</span>`);
  if (p.ile_zalacznikow) dopiski.push(ikonka('spinacz') + p.ile_zalacznikow);
  if (p.czeka_na_wyslanie) dopiski.push(('<span style="color:var(--zolty)">' + ikonka('klepsydra') + 'czeka na wysłanie</span>'));
  // Zamknięty punkt przechodzi trzy stany: czeka w telefonie → wysłane do biura → zatwierdzone przez biuro.
  // Pierwszy był widoczny od zawsze, dwa kolejne tylko w oknie punktu.
  if (p.status !== 'oczekuje' && p.status !== 'odwolany' && !p.czeka_na_wyslanie) {
    // 21.12: 2 = punkt naszej bazy zamknięty przez program (lokalizator: auto stoi w bazie), 1 = dowód był.
    // Przy 2 jeden krótki dopisek w jednej linii (telefon 320–375 px) — „zatwierdzone automatycznie” byłoby powtórzeniem.
    const autoBaza = Number(p.zamkniete_auto) === 2;
    if (autoBaza) dopiski.push(ikonka('fabryka') + 'zamknięte automatycznie');
    else if (p.do_przyjecia) dopiski.push('wysłane — biuro jeszcze nie zatwierdziło');
    else if (p.przyjeto_o) dopiski.push(p.przyjete_auto ? (ikonka('haczyk') + 'zatwierdzone automatycznie') : (ikonka('haczyk') + 'zatwierdzone przez biuro'));
    if (p.zamkniete_auto && !autoBaza) dopiski.push(ikonka('haczyk') + 'zamknięte automatycznie (dowód był)');
  }
  if (p.status === 'odwolany') dopiski.push('biuro zdjęło ten punkt — nie jedź');

  return `<button class="przystanek s-${p.status}${czekaNaBiuro ? ' do-zatwierdzenia' : ''}${nasze ? ' nasze' : ''}${
      nastepny ? ' nastepny' : ''}"
      ${klikalny ? `data-przystanek="${p.id}"` : 'disabled'}>
      <span class="numer">${numer}</span>
      <span class="srodek">
        <span class="nazwa">${nasze ? ikonka('fabryka') : ''}${escHtml(p.klient_nazwa)}</span>
        <span class="adres">${adresHtml(p) || '<i>brak adresu</i>'}</span>
        ${dopiski.length ? `<span class="dopisek dopiski">${dopiski.map(d => `<span class="dopis">${d}</span>`).join('')}</span>` : ''}
      </span>
      <span class="prawo">${nasze ? '<span class="plakietka p-nasze">NASZE</span>' : ''}${
        nasze && NAPISY_RODZAJU[p.rodzaj] ? `<span class="plakietka p-nasze">${NAPISY_RODZAJU[p.rodzaj]}</span>` : ''}${plakietka}${okno}</span>
    </button>`;
}

/* Wybór właściciela 7.12 (T-49): po zakończeniu trasy z karty znika „Uwaga w trasie” — nie ma już czego zgłaszać.
   „Po zakończeniu” = trasa zakończona ORAZ kierowca kliknął „Zakończ pracę” (albo to miniony dzień). W drodze powrotnej
   do bazy (ostatnia dostawa zamknięta, czas pracy jeszcze leci, na karcie stoi „Zakończ pracę”) przycisk zostaje.
   Przycisku „Udostępniaj położenie” nie ma wcale od 7.12 (właściciel: „Mamy IKOL, więc nie potrzebujemy tej funkcji
   wcale”) — patrz „udostepnianie polozenia” niżej. */
function trasaPoPracy(trasa, dzis) {
  return !!trasa && trasa.status === 'zakonczona' && (!!trasa.koniec_klik || String(trasa.data) < String(dzis));
}
function przyciskiKartyTrasy(trasa, dzis) {
  const poPracy = trasaPoPracy(trasa, dzis);
  return {
    uwaga: trasa.status !== 'odwolana' && trasa.data <= dzis && !poPracy,
  };
}

EKRANY.moja = {
  tytul: 'Moja trasa',
  poSynchronizacji() { if (stan.ekran === 'moja') pokazEkran('moja'); },
  async rysuj(pole, param) {
    const data = param.data || dzisiaj();
    mojaTrasa = await wczytajMojaTrase(data, param.zPamieci);

    const wybor = `<div class="pasek-narzedzi pasek-dnia">
        <label class="pole-dnia">Dzień<input type="date" id="data-trasy" value="${data}"></label>
        <span class="nawigacja-dnia">
          <button id="dzien-wczoraj" class="strzalka" aria-label="Poprzedni dzień" title="Poprzedni dzień">${ikonka('strzalka-lewo')}<span class="napis">Poprzedni</span></button>
          <button id="dzien-dzis"${data === dzisiaj() ? ' aria-current="date"' : ''}>Dziś</button>
          <button id="dzien-jutro" class="strzalka" aria-label="Następny dzień" title="Następny dzień"><span class="napis">Następny</span>${ikonka('strzalka-prawo', 16, true)}</button>
        </span>
        <button id="btn-mapa"${mojaTrasa ? '' : ' title="Mapa pokaże się, gdy na ten dzień będziesz mieć trasę"'}>${ikonka('mapa')}Mapa</button>
        ${mojaTrasa ? '' : '<span class="male slaby" id="mapa-powod">Mapa pokaże się, gdy na ten dzień będziesz mieć trasę.</span>'}
      </div>`;
    const podepnijDni = () => {
      pole.querySelector('#data-trasy').onchange = e => pokazEkran('moja', { data: e.target.value });
      pole.querySelector('#dzien-wczoraj').onclick = () => pokazEkran('moja', { data: przesunDate(data, -1) });
      pole.querySelector('#dzien-dzis').onclick = () => pokazEkran('moja', { data: dzisiaj() });
      pole.querySelector('#dzien-jutro').onclick = () => pokazEkran('moja', { data: przesunDate(data, 1) });
    };

    if (!mojaTrasa) {
      pole.innerHTML = wybor + `<div class="karta"><div class="pusto">
          <span class="duza-ikona">${ikonka('pusto')}</span>
          Na ten dzień nie masz zaplanowanej trasy.
          <div class="male" style="margin-top:8px">Biuro układa trasy rano — odśwież za chwilę.</div>
        </div></div>`;
      podepnijDni();
      pole.querySelector('#btn-mapa').disabled = true;
      return;
    }

    przeliczLicznik(mojaTrasa);
    ETA.policz(mojaTrasa);
    ETA.pilnuj(mojaTrasa);           // godziny i koniec trasy idą z zegarem (co minutę)
    const nastepny = nastepnyPrzystanek(mojaTrasa);
    const l = mojaTrasa.licznik;
    const zrobione = l.dostarczone + l.nieudane;
    const wSieci = mojaTrasa.przystanki;
    const widac = przyciskiKartyTrasy(mojaTrasa, dzisiaj());

    pole.innerHTML = wybor + `
      <!-- 14.12.2026 (właściciel, F): bez wstęgi o zapisach, które nie przeszły — kierowca dostał jednorazowy komunikat
           „Ten zapis nie wszedł — zrób go jeszcze raz”, a zapis leży bez zmian w pamięci telefonu. -->
      ${kartaNastepnegoPunktu(mojaTrasa)}
      <div class="karta scisla">
        <div class="karta-gora">
          <div>
            <h2 class="nazwa-trasy" style="margin:0">${plakietkaNrTrasy(mojaTrasa)}${mojaTrasa.nazwa ? `<span>${escHtml(mojaTrasa.nazwa)}</span>` : ''}${
              /* Decyzja właściciela 18.12: kierowca widzi „Załadowane HH:MM · imię” (magazyn w GK Produkcja) też tu, nie tylko w Historii tras. */
              typeof plakietkaZaladowane === 'function' ? plakietkaZaladowane(mojaTrasa) : ''}</h2>
            <div class="male slaby">
              ${opisTrasyHtml(mojaTrasa, { kierowca: mojaTrasa.kierowca_imie || (stan.uz && stan.uz.imie) })}
              ${mojaTrasa.rejestracja ? '· <span style="white-space:nowrap">' + escHtml(mojaTrasa.rejestracja) + '</span>' : ''}
              ${mojaTrasa.start_o && mojaTrasa.status !== 'planowana' ? '· start ' + samaGodzina(mojaTrasa.start_o) : ''}
            </div>
          </div>
          <span class="plakietka p-${mojaTrasa.status}">${escHtml(etykietaStatusuTrasy(mojaTrasa.status))}</span>
        </div>
        ${napisDrogKierowcy(mojaTrasa)}
        ${mojaTrasa.flotex && !mojaTrasa.flotex.sprawny ? `<div class="wstega blad"
            style="margin:4px 0 10px">${ikonka('ostrzezenie')}Auto według GK Flota: ${escHtml(
            (mojaTrasa.flotex.powody || []).join('; ') || 'niesprawne')} — zadzwoń do biura</div>` : ''}
        <div class="male"><b>${zrobione}</b> z <b>${l.wszystkie}</b>
          ${odmiana(l.wszystkie, 'punktu', 'punktów', 'punktów')}
          ${l.nieudane ? `· <span style="color:var(--czerwony)">${l.nieudane}
            ${odmiana(l.nieudane, 'nieudana', 'nieudane', 'nieudanych')}</span>` : ''}
          <span id="znacznik-kolejki" class="slaby" style="float:right"></span></div>
        ${mojaTrasa.koniec_teraz && mojaTrasa.status !== 'zakonczona' && mojaTrasa.status !== 'odwolana'
        ? `<div class="male slaby" style="margin-top:2px" data-eta-trasa="${escHtml(mojaTrasa.id)}" data-eta-pole="koniec">${ETA.opisKonca(mojaTrasa)}</div>` : ''}
        <div class="postep">
          <i class="ok" style="width:${l.wszystkie ? l.dostarczone / l.wszystkie * 100 : 0}%"></i>
          <i class="nie" style="width:${l.wszystkie ? l.nieudane / l.wszystkie * 100 : 0}%"></i>
        </div>
        ${mojaTrasa.uwagi ? `<div class="wstega info" style="margin-top:12px">${ikonka('pinezka')}${escHtml(mojaTrasa.uwagi)}</div>` : ''}
        ${(mojaTrasa.uwagi_trasy || []).length ? `<div class="male slaby" style="margin-top:10px" id="uwagi-zgloszone">
            ${ikonka('ostrzezenie')}Zgłoszone biuru: ${(mojaTrasa.uwagi_trasy || []).slice(0, 3).map(u =>
              `${escHtml(u.powod_nazwa || nazwaPowoduUwagi(u.powod))} ${escHtml(samaGodzina(u.czas_serwera))}${
                u.czeka_na_wyslanie ? ' (wyślę, gdy wróci zasięg)' : ''}`).join(', ')}${
            mojaTrasa.uwagi_trasy.length > 3 ? '…' : ''}</div>` : ''}
        ${htmlPrzypomnieniaPozniej(mojaTrasa)}
        ${(mojaTrasa.inne_trasy_dnia || []).length ? `<div class="wstega uwaga" style="margin-top:10px">
            Masz dziś jeszcze ${mojaTrasa.inne_trasy_dnia.length}
            ${odmiana(mojaTrasa.inne_trasy_dnia.length, 'trasę', 'trasy', 'tras')}:
            ${mojaTrasa.inne_trasy_dnia.map(x =>
              `<b>${escHtml(napisNrTrasy(x))}</b>${escHtml(x.nazwa ? ' ' + x.nazwa : '')} (${x.ile || 0} pkt)`).join(', ')}
            — pokaże się po zamknięciu tej.</div>` : ''}
        <div class="przyciski przyciski-trasy" style="margin-top:12px">
          ${mojaTrasa.status === 'planowana' && mojaTrasa.start_o
            ? `<span class="pracuje-od">${ikonka('zegar')}Pracuję od <b>${escHtml(samaGodzina(mojaTrasa.start_o))}</b></span>`
              + '<button class="glowny" id="btn-start">' + ikonka('odtworz') + 'Rozpocznij trasę</button>'
            : mojaTrasa.status === 'planowana' ? ('<button class="glowny" id="btn-start">' + ikonka('odtworz') + 'Rozpocznij pracę</button>') : ''}
          ${zrobione === l.wszystkie && (l.wszystkie || (mojaTrasa.przystanki || []).length) && !mojaTrasa.koniec_klik && mojaTrasa.status !== 'odwolana'
        ? ('<button class="glowny" id="btn-koniec">' + ikonka('haczyk') + 'Zakończ pracę</button>') : ''}
          ${widac.uwaga ? ('<button id="btn-uwaga">' + ikonka('ostrzezenie') + 'Uwaga w trasie</button>') : ''}
          <button id="btn-mapa-link">${ikonka('mapa')}Cała trasa w Google Maps</button>        </div>
      </div>
      <div class="mapa ukryty" id="mapa-kierowcy"></div>
      <div id="lista-przystankow">
        ${wSieci.map((p, i) => kartaPrzystanku(p, i + 1, true, p === nastepny)).join('') ||
      '<div class="karta"><div class="pusto">Trasa jest pusta — biuro jeszcze nie dodało punktów.</div></div>'}
      </div>`;

    podepnijDni();
    pole.querySelectorAll('[data-przystanek]').forEach(b =>
      b.onclick = () => oknoPrzystanku(Number(b.dataset.przystanek)));

    // Po zapisie dostawy ekran rysuje się od nowa i lądował na górze — kierowca
    // przewijał listę w kółko, żeby znaleźć, gdzie jedzie dalej. Pokazujemy
    // mu ten punkt sami. Wzorzec ten sam co w biurze (zapamiętana pozycja).
    // (Ten kawałek stał wcześniej w gałęzi „brak trasy”, przed deklaracją
    // `nastepny` — dzień bez zlecenia kończył się wtedy błędem ekranu.)
    // T-05 (12.12): w trasie następny punkt stoi na górze ekranu jako karta z przyciskami — wtedy zostajemy na górze.
    const kartaNP = pole.querySelector('#nastepny-punkt');
    if (kartaNP && nastepny) {
      pole.querySelector('#np-dostarczone').onclick = () => zacznijDostarczone(nastepny);
      pole.querySelector('#np-szczegoly').onclick = () => oknoPrzystanku(nastepny.id);
    }
    const kartaNastepnego = nastepny && pole.querySelector('.przystanek.nastepny');
    if (kartaNastepnego && stan.pokazNastepny) {
      stan.pokazNastepny = false;
      if (!kartaNP) setTimeout(() => kartaNastepnego.scrollIntoView({ block: 'center' }), 0);
    }

    const btnStart = pole.querySelector('#btn-start');
    if (btnStart) btnStart.onclick = () => rozpocznijZlecenie(mojaTrasa, data);
    const btnKoniec = pole.querySelector('#btn-koniec');
    if (btnKoniec) btnKoniec.onclick = async () => {
      // Właściciel 2026-11-25: czas pracy kończy się kliknięciem po powrocie do bazy (jak „Rozpocznij” rano).
      // GPS tylko ostrzega, gdy kierowca jest daleko od bazy — nie blokuje (bywa bez zasięgu i bez zgody na położenie).
      let daleko = '';
      const baza = mojaTrasa.baza_lat != null ? [mojaTrasa.baza_lat, mojaTrasa.baza_lon] : null;
      if (baza && window.ETA && ETA.odlegloscKm) {
        const gdzie = await biezacePolozenie();
        if (gdzie) {
          const km = ETA.odlegloscKm(gdzie.lat, gdzie.lon, baza[0], baza[1]);
          if (km > 1) daleko = ' Według położenia jesteś ' + (km < 10 ? km.toFixed(1) : Math.round(km)).toString().replace('.', ',') + ' km od bazy.';
        }
      }
      if (!await potwierdz('Zakończyć pracę?', 'Czy jesteś w bazie? Czas pracy kończy się teraz.' + daleko)) return;
      await doKolejki({ typ: 'stan_trasy', trasa: mojaTrasa.id, stan: 'koniec', czas: czasTeraz() },
        'Praca zakończona');
      // T-49 (właściciel 7.12): po zakończeniu pracy udostępnianie położenia wyłącza się samo — tak jak przycisk
      // „Wyłącz położenie” (doKolejki rzuca przy nieudanym zapisie, więc tu „Zakończ pracę” już się zapisało).
      if (wylaczSledzenie()) komunikat('Udostępnianie położenia wyłączone');
      mojaTrasa.status = 'zakonczona'; mojaTrasa.koniec_klik = 1; mojaTrasa.koniec_o = czasTeraz();
      await Kolejka.zapamietaj('moja-trasa-' + data, mojaTrasa);
      pokazEkran('moja', { data, zPamieci: true });
      komunikat('Nie zapomnij o raporcie pracy', 'ok');
      if (window.ReakcjeTras) { try { ReakcjeTras.poKoncuTrasy(mojaTrasa); } catch (e) { /* bez reakcji */ } }
    };
    const btnUwaga = pole.querySelector('#btn-uwaga');
    if (btnUwaga) btnUwaga.onclick = () => oknoUwagiTrasy(mojaTrasa, nastepny);
    const btnPozniej = pole.querySelector('#btn-zaladunek-pozniej');
    if (btnPozniej) btnPozniej.onclick = () => pokazEkran('zaladunek', { data });
    pole.querySelector('#btn-mapa-link').onclick = () => oknoLinkuDoMap(mojaTrasa.id, true);

    pole.querySelector('#btn-mapa').onclick = () => {
      const pojemnik = pole.querySelector('#mapa-kierowcy');
      const chowamy = !pojemnik.classList.contains('ukryty');
      pojemnik.classList.toggle('ukryty', chowamy);
      if (chowamy) return;
      if (!mapaKierowcy || mapaKierowcy._pojemnik !== pojemnik) {
        mapaKierowcy = Mapa.zaloz(pojemnik);
        mapaKierowcy._pojemnik = pojemnik;
      }
      mapaKierowcy.invalidateSize();
      // Baza z TRASY, nie z ogólnego ustawienia — kierowca może wyjeżdżać
      // z innego magazynu niż domyślny dla firmy.
      const bazaTrasy = mojaTrasa.baza_lat != null
        ? [mojaTrasa.baza_lat, mojaTrasa.baza_lon]
        : (stan.ustawienia.baza_lat
           ? [Number(stan.ustawienia.baza_lat), Number(stan.ustawienia.baza_lon)] : null);
      // Kopia zlecenia w telefonie może być starsza niż ta zmiana — brak pola
      // 'uklad' znaczy dawne zachowanie, czyli start i powrót w bazie.
      const uklad = mojaTrasa.uklad || 'baza_baza';
      const ile = Mapa.rysujTrase(mapaKierowcy, wSieci, {
        bazaStart: uklad.startsWith('baza_') ? bazaTrasy : null,
        bazaKoniec: uklad.endsWith('_baza') ? bazaTrasy : null,
        bazaNazwa: mojaTrasa.baza_nazwa,
      });
      if (!ile) komunikat('Żaden punkt nie ma jeszcze odnalezionego adresu na mapie');
    };

    odswiezStanSieci();
  },
};

/* Po „Rozpocznij pracę” (czas pracy już leci, trasa czeka na załadunek) przycisk dalej mówił „Rozpocznij pracę” —
   od 5.12 (właściciel) Moja trasa pokazuje „Pracuję od GG:MM”, a przycisk (i ten pod Załadunkiem) „Rozpocznij trasę”.

   „▶ Rozpocznij pracę” — jedna akcja dla dwóch miejsc: przycisku na Mojej
   trasie i dużego przycisku pod listą Załadunku, który pojawia się, gdy
   wszystko jest potwierdzone (kierowca kończy załadunek właśnie tam).

   Twarda blokada, nie pytanie. Auto nie rusza, dopoki kazda pozycja nie ma
   numeru zamowienia (zdjecie od UI etapu 2 jest nieobowiazkowe) — serwer
   pilnuje tego samego niezaleznie, wiec objazd przez wylaczony JavaScript
   tez nic nie da.                                                           */
async function rozpocznijZlecenie(trasa, data) {
  const zostalo = await nieodhaczone(trasa);
  if (zostalo) {
    // Kliknięcie przy bazie to początek pracy kierowcy: czas liczy się od razu (serwer zapisuje tylko start_o,
    // trasa zostaje „planowana”). Wyjazd dalej czeka na numery zamówień — jak dotąd.
    if (!trasa.start_o) {
      await doKolejki({ typ: 'stan_trasy', trasa: trasa.id, stan: 'start', czas: czasTeraz() }, null);
      trasa.start_o = czasTeraz();
      await Kolejka.zapamietaj('moja-trasa-' + data, trasa);
      mojaTrasa = trasa;
      komunikat('Czas pracy liczy się. Wyjazd po potwierdzeniu załadunku.', 'ok');
    } else if (brakiDoWyjazdu(trasa).zabrane || brakiDoWyjazdu(trasa).plyty || brakiDoWyjazdu(trasa).wz_biura || brakiDoWyjazdu(trasa).wz
               || brakiDoWyjazdu(trasa).ladunek) {
      // Brakuje (także) „Zabrane” przy „Do zabrania dodatkowo” albo „Sprawdzone — brak widocznych uszkodzeń” — jedno zdanie ze wszystkimi liczbami.
      komunikat('Czas pracy już liczy się. ' + tekstBrakowDoWyjazdu(brakiDoWyjazdu(trasa)), 'uwaga');
    } else {
      // Czas pracy już leci — to podpowiedź, co jeszcze zostało do wyjazdu, a nie błąd (bez czerwieni).
      komunikat('Czas pracy już liczy się. Do wyjazdu brakuje numeru zamówienia przy '
        + zostalo + ' ' + odmiana(zostalo, 'pozycji', 'pozycjach', 'pozycjach') + '.', 'uwaga');
    }
    pokazEkran('zaladunek', { data });
    return;
  }
  await doKolejki({ typ: 'stan_trasy', trasa: trasa.id, stan: 'start', czas: czasTeraz() },
    'Trasa rozpoczęta');
  trasa.status = 'w_toku'; trasa.start_o = czasTeraz();
  await Kolejka.zapamietaj('moja-trasa-' + data, trasa);
  // Z Załadunku trasa przychodzi z osobnego wczytania — Moja trasa ma pokazać
  // TEN stan (już „w toku”), a nie pytać serwer, do którego zapis jeszcze leci.
  mojaTrasa = trasa;
  pokazEkran('moja', { data, zPamieci: true });
}

/* „została 1 pozycja / zostały 4 pozycje / zostało 5 pozycji” — czasownik
   odmienia się razem z rzeczownikiem („zostało 4 pozycje” raziło). */
function tekstNiepotwierdzonych(ile) {
  return `Najpierw potwierdź załadunek — ${odmiana(ile, 'została', 'zostały', 'zostało')} ${ile} `
    + `${odmiana(ile, 'pozycja', 'pozycje', 'pozycji')}.`;
}

/* ------------------------------------------------------- „Moje auto” */

/* Przegląd miesięczny, usterka, awaria — to prowadzi GK Flota, nie GK Trasy.
   GK Trasy prosi GK Flota o jednorazowy link (ważny 2 minuty, bez drugiego
   logowania) i przechodzi pod niego. Z GK Flota wraca się przyciskiem
   „← GK Trasy” na adres podany tutaj jako powrot. Zapisy czekające
   w kolejce zostają w pamięci telefonu i wyślą się po powrocie.

   powrot = adres TEJ aplikacji, nie samo źródło: otwarta z GitHub Pages
   wraca na https://…github.io/gk-panel-aplikacje/trasy/ — samo „…github.io/”
   prowadziłoby kierowcę na pustą stronę konta GitHub, a kolejka zapisów
   czeka właśnie pod adresem aplikacji.                                     */
EKRANY.mojeauto = {
  tytul: 'Moje auto',
  async rysuj(pole) {
    pole.innerHTML = '<div class="pusto">Otwieram GK Flota…</div>';
    const w = await API.post('/api/flotex/wejscie', { powrot: adresAplikacji() });
    location.href = w.adres;
  },
};

/* ------------------------------------------------- okno jednego przystanku */

/* „Dostarczone” / „Załatwione” — jedno wejście dla okna punktu i dla karty „Następny punkt” (T-05, 12.12.2026):
   te same kontrole przed oknem dowodów i to samo okno (zapis idzie tą samą kolejką co dotąd). */
function zacznijDostarczone(p) {
  // Trasa jeszcze nie ruszyła, a załadunek ma braki (numer zamówienia albo „Zabrane”): najpierw Załadunek.
  // Dostawy do klienta przed wyjazdem program i tak nie przyjmie (kontrola numerów — bez zmian).
  if (!p.nasze && mojaTrasa && mojaTrasa.status === 'planowana' && typeof brakiDoWyjazdu === 'function') {
    const braki = brakiDoWyjazdu(mojaTrasa);
    if (braki.numer || braki.zabrane || braki.plyty || braki.wz_biura) {
      komunikat(tekstBrakowDoWyjazdu(braki), 'uwaga');
      pokazEkran('zaladunek', { data: mojaTrasa.data });
      return;
    }
  }
  // „Załaduję później” (10.12): odłożona pozycja nie jest załadowana — dostawę zamyka się po wpisaniu numeru
  // (program i tak by jej nie przyjął). „Nie udało się” zostaje dostępne.
  if (!p.nasze && typeof odlozonaNaPozniej === 'function' && odlozonaNaPozniej(p)) {
    komunikat(typeof wzNaTrasie === 'function' && wzNaTrasie(mojaTrasa)
      ? 'Najpierw załaduj tę dostawę — potwierdź każdy WZ na ekranie Załadunek.'
      : 'Najpierw załaduj tę dostawę — wpisz numer zamówienia na ekranie Załadunek.', 'uwaga');
    pokazEkran('zaladunek', { data: mojaTrasa.data });
    return;
  }
  oknoDostarczone(p);
}

function oknoPrzystanku(id) {
  const p = mojaTrasa.przystanki.find(x => x.id === id);
  if (!p) return;
  const zamkniety = p.status !== 'oczekuje';
  const odwolany = p.status === 'odwolany';
  /* R12 (2026-11-09): dostawę, którą biuro już zatwierdziło („Zatwierdź”), kierowca z telefonu nie cofa — serwer
     odłożyłby taki zapis do „Odrzuconych”. Zamiast przycisku, który i tak nie zadziała, jest wyjaśnienie. */
  const przyjetaPrzezBiuro = zamkniety && !odwolany && !!p.przyjeto_o && !p.do_przyjecia && !p.czeka_na_wyslanie;
  // „Do zabrania dodatkowo” (2026-12-07): przy dostawie do klienta; po wyjeździe nic nie blokuje, ale da się zaznaczyć.
  const doZabrania = !p.nasze && !odwolany && typeof jestCoZabrac === 'function' && jestCoZabrac(p);
  const czekaZabrane = doZabrania && !zamkniety && !p.zabrane_o;

  okno({
    tytul: p.klient_nazwa, ikona: p.nasze ? 'fabryka' : '',
    tresc: `
      <div class="karta scisla" style="margin:0 0 14px">
        <div><b>${escHtml(adresJednymCiagiem(p)) || 'brak adresu'}</b></div>
        ${p.osoba ? `<div class="male slaby">${ikonka('osoba')}${escHtml(p.osoba)}</div>` : ''}
        ${p.telefon ? `<a class="przycisk-tel" href="tel:${escHtml(p.telefon.replace(/\s/g, ''))}">${ikonka('telefon-sluchawka')}Zadzwoń: ${escHtml(p.telefon)}</a>` : ''}
        ${p.godziny ? `<div class="male slaby">${ikonka('zegar')}${escHtml(p.godziny)}</div>` : ''}
        ${p.klient_uwagi ? `<div class="wstega uwaga" style="margin:10px 0 0">${escHtml(p.klient_uwagi)}</div>` : ''}
      </div>
      ${p.nasze ? `<div class="wstega info">To nasze miejsce — doładunek albo odbiór,
          nie dostawa do klienta.
          ${NAPISY_RODZAJU[p.rodzaj] ? `<br><b>Co zrobić:</b> ${NAPISY_RODZAJU[p.rodzaj]}.` : ''}
          ${wymogiPunktu(p).length ? `<br><b>Oddajesz:</b> ${escHtml(napisZestawu(p, wymogiPunktu(p)))}.` : ''}</div>` : ''}
      ${p.towar ? `<p><b>Towar:</b> ${escHtml(p.towar)}</p>` : ''}
      ${typeof htmlWzMagazynu === 'function' ? htmlWzMagazynu(p) : ''}
      ${p.dokument && !p.nasze ? `<p><b>Numer zamówienia:</b> ${escHtml(p.dokument)}</p>` : ''}
      ${p.uwagi ? `<p><b>Uwagi do dostawy:</b> ${escHtml(p.uwagi)}</p>` : ''}
      ${!p.nasze && !zamkniety && typeof odlozonaNaPozniej === 'function' && odlozonaNaPozniej(p)
        ? `<div class="wstega uwaga" id="info-pozniej">${ikonka('zegar')}Ten towar nie jest jeszcze załadowany („Załaduję później”).
            Zanim tu dojedziesz, wpisz numer zamówienia na ekranie Załadunek.</div>` : ''}
      ${!p.nasze && p.notatka_zaladunku ? `<p><b>Notatka z załadunku:</b> ${escHtml(p.notatka_zaladunku)}</p>` : ''}
      ${doZabrania ? htmlDoZabrania(p, false)
        + (czekaZabrane ? (p.numer_kierowcy
          ? `<button type="button" class="zielony duzy" id="btn-zabrane" style="margin:8px 0 12px">${ikonka('haczyk')}Zabrane</button>`
          : '<div class="male slaby" style="margin:6px 0 12px">„Zabrane” zaznaczysz na ekranie Załadunek, razem z numerem zamówienia.</div>')
          : '<div style="height:12px"></div>') : ''}
      ${p.status === 'oczekuje' && p.zwrot_powod ? `<div class="wstega uwaga">${ikonka('cofnij')}Biuro zwróciło ten punkt do poprawy:
          <b>${escHtml(p.zwrot_powod)}</b> — popraw i zamknij jeszcze raz.</div>` : ''}
      ${zamkniety ? `<div class="wstega ${p.status === 'dostarczone' ? 'info' : 'uwaga'}">
          ${p.status === 'dostarczone' ? (p.nasze ? (ikonka('haczyk') + 'Załatwione') : (ikonka('haczyk') + 'Dostarczone'))
            : odwolany ? 'Biuro zdjęło ten punkt z trasy — nie musisz tam jechać'
            : (ikonka('zamknij') + 'Nieudane: ') + escHtml(p.powod)}
          ${p.zamkniete_o ? ' o ' + samaGodzina(p.zamkniete_o) : ''}
          ${p.odebral ? '<br>Odebrał: ' + escHtml(p.odebral) : ''}
          ${p.notatka ? '<br>' + escHtml(p.notatka) : ''}
        </div>
        ${przyjetaPrzezBiuro
          ? `<div class="male slaby" id="info-przyjete">${p.przyjete_auto ? (ikonka('haczyk') + 'Dostawa zatwierdzona automatycznie.') : (ikonka('haczyk') + 'Biuro zatwierdziło tę dostawę.')} Jeśli to pomyłka, zadzwoń do biura —
              biuro może ją zwrócić do poprawy.</div>`
          : '<button class="tekstowy" id="btn-cofnij">Pomyłka — otwórz ten punkt ponownie</button>'}` : ''}
      <a class="glowny" href="${linkNawigacji(p)}" target="_blank" rel="noopener"
         style="display:block;text-align:center;padding:16px;border-radius:8px;
                background:var(--granat);color:var(--na-marce);text-decoration:none;font-weight:600;margin-top:8px">
        ${ikonka('mapa')}${p.nasze ? 'Nawiguj do magazynu' : 'Nawiguj do klienta'}</a>
      ${mojaTrasa && mojaTrasa.pojazd_typ === 'ciezarowe' ? '<div class="male slaby" style="margin-top:6px">Zwykła nawigacja '
        + 'osobowa — trasę ciężarową daje odnośnik od biura.</div>' : ''}
      ${p.nasze ? '' : '<button class="maly" id="btn-uwaga" style="margin-top:10px">'
        + (ikonka('pinezka') + 'Dopisz uwagę o dojeździe</button>')}`,
    przyciski: zamkniety ? [{ napis: 'Zamknij', klik: z => z() }] : [
      { napis: 'Nie udało się', ikona: 'zamknij', klasa: 'czerwony', klik: z => { z(); oknoNieudanej(p); } },
      { napis: p.nasze ? 'Załatwione' : 'Dostarczone', klasa: 'glowny',   // 17.12: akcja = główny; bez ikony, bo w oknie jest też „Nawiguj”
        klik: z => { z(); zacznijDostarczone(p); } },
    ],
    poOtwarciu: pole => {
      if (doZabrania) wstawZdjeciaDoZabrania(pole, p);
      if (typeof wstawZdjeciaWzMagazynu === 'function') wstawZdjeciaWzMagazynu(pole, p);   // 17.12: WZ od magazynu do wglądu
      const btnZabrane = pole.querySelector('#btn-zabrane');
      if (btnZabrane) btnZabrane.onclick = async () => {
        zamknijOkno();
        await zapiszZabrane(p, mojaTrasa);
        pokazEkran('moja', { data: mojaTrasa.data, zPamieci: true });
      };
      const btnUwaga = pole.querySelector('#btn-uwaga');
      if (btnUwaga) btnUwaga.onclick = () => { zamknijOkno(); oknoUwagiDojazdowej(p); };
      const cofnij = pole.querySelector('#btn-cofnij');
      if (cofnij) cofnij.onclick = async () => {
        if (!await potwierdz('Otworzyć punkt ponownie?',
          'Status wróci do „do zrobienia”. Zdjęcia i podpis zostaną w archiwum.')) return;
        await zapiszDostawe(p, { status: 'oczekuje' });
        zamknijOkno();
      };
    },
  });
}

/* ------------------------------------------------- potwierdzenie dostawy */

/* Brudnopis niedokończonej dostawy.

   Zdjęcia, podpis i notatka żyły wyłącznie w pamięci otwartego okna. Aparat
   telefonu potrafi wypchnąć przeglądarkę z pamięci — wtedy kierowca traci
   wszystko i robi dostawę drugi raz, na dworze, przy kliencie. To jedyne dane
   w programie, których nie da się odtworzyć inaczej niż powrotem pod adres. */
function kluczSzkicu(p) {
  return 'szkic-' + p.id + '-' + (stan.uz ? stan.uz.id : 0);
}

/* Czyste funkcje — bez DOM-u, żeby dało się je sprawdzić testem. */
function szkicZOkna(dane) {
  return {
    odebral: dane.odebral || '', notatka: dane.notatka || '',
    powod: dane.powod || '', podpis: dane.podpis || null,
    zdjecia: (dane.zdjecia || []).slice(), kiedy: new Date().toISOString(),
  };
}
function szkicPusty(szkic) {
  if (!szkic) return true;
  return !szkic.odebral && !szkic.notatka && !szkic.powod && !szkic.podpis
    && !(szkic.zdjecia || []).length;
}

/* Kierowca dopisuje do kartoteki to, czego biuro nie wie: „brama na kod",
   „wózek widłowy tylko do 14". Idzie tą samą kolejką co dostawy, więc działa
   bez zasięgu. Serwer sprawdza, czy ten klient jest na trasie tego kierowcy. */
function oknoUwagiDojazdowej(p) {
  okno({
    tytul: 'Dopisz do kartoteki: ' + p.klient_nazwa,
    tresc: `
      <p class="male slaby">To zostanie w kartotece klienta — zobaczy to biuro
        i drugi kierowca przy zastępstwie. Podpisujemy Twoim imieniem i datą.</p>
      <label>Co warto wiedzieć o dojeździe
        <textarea id="u-tekst" maxlength="300"
          placeholder="np. wjazd od podwórza, brama na kod 1234, wózek tylko do 14"></textarea>
      </label>
      ${p.klient_uwagi ? `<p class="male slaby">Teraz w kartotece:<br>${
        escHtml(p.klient_uwagi)}</p>` : ''}`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Dopisz', ikona: 'pinezka', klasa: 'glowny', klik: async z => {
        const tekst = (document.getElementById('u-tekst') || {}).value || '';
        if (!tekst.trim()) return;
        z();
        await doKolejki({ typ: 'uwaga_klienta', klient: p.klient, tekst: tekst.trim() },
          'Dopisane do kartoteki');
      } },
    ],
  });
}

/* „Uwaga w trasie”: objazd, długi załadunek, awaria — w dowolnej chwili, także bez zasięgu (kolejka jak przy dostawie).
   To informacja dla biura; plan trasy i godziny same się nie zmieniają. Czas zgłoszenia zapisuje serwer. */
function oknoUwagiTrasy(trasa, nastepny) {
  const zdjecia = [];
  let powod = '';
  const otwarte = trasa.przystanki.filter(p => p.status === 'oczekuje');
  okno({
    tytul: 'Uwaga w trasie',
    ikona: 'ostrzezenie',
    tresc: `
      <label>Co się dzieje? <span style="color:var(--czerwony)">*</span></label>
      <div class="chipy" id="uw-powody">
        ${POWODY_UWAG_TRASY.map(x => `<button type="button" class="chip" data-powod="${x[0]}">${escHtml(x[1])}</button>`).join('')}
      </div>
      <label style="margin-top:10px">Przy którym punkcie jesteś?
        <select id="uw-punkt">
          <option value="">— w drodze, poza punktem —</option>
          ${otwarte.map(p => `<option value="${p.id}"${nastepny && p.id === nastepny.id ? ' selected' : ''}>${
            escHtml(p.klient_nazwa)}</option>`).join('')}
        </select>
      </label>
      <label>Notatka <span class="slaby">(nieobowiązkowa — np. ile to potrwa)</span>
        <textarea id="uw-notatka" maxlength="500" placeholder="np. zamknięty most, jadę przez Kórnik, ok. 40 minut dłużej"></textarea>
      </label>
      <label>Zdjęcie <span class="slaby">(nieobowiązkowe)</span></label>
      ${przyciskAparatu('uw-zdjecia')}
      <div class="miniatury" id="uw-miniatury"></div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Wyślij do biura', ikona: 'ostrzezenie', klasa: 'glowny', klik: async z => {
        if (!powod) { komunikat('Wybierz, co się dzieje', 'blad'); return; }
        const punkt = document.getElementById('uw-punkt').value;
        const notatka = document.getElementById('uw-notatka').value.trim();
        z();
        await doKolejki({
          typ: 'uwaga_trasy', trasa: trasa.id, przystanek: punkt ? Number(punkt) : null, powod, notatka,
          zdjecie: zdjecia[0] || null, czas: czasTeraz(),
        }, 'Biuro dostało uwagę');
        // Ekran i kopia trasy w telefonie pokazują zgłoszenie od razu, serwer da prawdziwy wpis po wysłaniu.
        await nalozKolejke(trasa);
        await Kolejka.zapamietaj('moja-trasa-' + trasa.data, trasa);
        pokazEkran('moja', { data: trasa.data, zPamieci: true });
      } },
    ],
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-powod]').forEach(b => b.onclick = () => {
        pole.querySelectorAll('[data-powod]').forEach(x => x.classList.remove('wybrany'));
        b.classList.add('wybrany');
        powod = b.dataset.powod;
      });
      pole.querySelector('#uw-zdjecia').onchange = e => {
        zdjecia.length = 0;
        dodajZdjecia(Array.from(e.target.files).slice(0, 1), zdjecia, pole.querySelector('#uw-miniatury'), e.target);
      };
    },
  });
}

/* Czego brakuje do dowodu dostawy — lista do miękkiego ostrzeżenia „Brakuje: …” (nie blokuje zapisu). Czysta funkcja:
   wymogi punktu, dane z okna ({odebral, podpis, zdjecia, notatka, dokument}), czy to nasze miejsce.
   D8 (właściciel 2026-11-25): po zmianie, która dała punktom klienta wymogi domyślne (zdjęcie, notatka), kierowca
   z samym zdjęciem i notatką nie dostawał żadnego ostrzeżenia, choć nie ma ani podpisu, ani nazwiska odbierającego —
   u klienta brak podpisu to dalej miękkie „Brakuje: podpis klienta” (od 9.12 pola „Kto odebrał” na telefonie już nie ma). Gdy biuro wymaga któregoś z nich jawnie,
   zostaje osobna pozycja jak dotąd. Punkt bez żadnych wymogów (dawny) ma tylko ostrzeżenie „Brak dowodu dostawy”. */
function brakiDowoduDostawy(wymogi, dane, nasze) {
  const brakuje = [];
  if (!wymogi.length) return brakuje;
  if (wymogi.includes('podpis') && !dane.podpis) brakuje.push(nasze ? 'podpis' : 'podpis klienta');
  if (!nasze && !wymogi.includes('podpis') && !dane.podpis) {
    brakuje.push('podpis klienta');
  }
  if (wymogi.includes('zdjecie') && !dane.zdjecia.length) brakuje.push('zdjęcie');
  if (wymogi.includes('notatka') && !dane.notatka) brakuje.push('notatka');
  if (wymogi.includes('dokument') && !dane.dokument) brakuje.push('numer zamówienia');
  return brakuje;
}

/* Twarde braki (właściciel 2026-11-26): bez nich nie da się zakończyć punktu — u klienta zdjęcie i podpis, w naszej
   lokalizacji zdjęcie i notatka, plus to, co biuro dodało (np. podpis albo numer zamówienia w naszym miejscu). Czysta funkcja, bez ostrzeżenia
   o podpisie u klienta (to zostaje miękkie, w brakiDowoduDostawy). Wyjście awaryjne: „Nie mogę zakończyć” z powodem
   w notatce — punkt zamyka się z notatką zaczynającą się od PREFIKS_BEZ_DOWODU, a biuro widzi czerwony znacznik. */
const PREFIKS_BEZ_DOWODU = 'Bez dowodu: ';
/* Sprawdzanie płyt przy postoju w NASZYM miejscu (decyzja właściciela 7.12): kierowca wybiera jedno z dwóch —
   „Sprawdzone — brak widocznych uszkodzeń…” (1) albo „Nic stąd nie zabieram” (2). Gdy biuro ustawiło rodzaj „Dostawa” (kierowca tylko
   zostawia towar), pytania nie ma. Czyste funkcje; brakiTwardeDostawy zostaje bez zmian. */
const NAPIS_BRAKU_PLYT = 'potwierdzenie płyt (zaznacz jedno z dwóch)';
function pytaOPlyty(p) {
  // 21.12: powrót na plac (punkt bazy bez towaru, po wszystkich klientach) — nic stąd nie bierze, „Jestem” wystarcza
  return !!p && typeof p === 'object' && !!p.nasze && p.rodzaj !== 'dostawa' && !p.baza_bez_towaru;
}
function brakSprawdzeniaPlyt(p, dane) {
  if (!pytaOPlyty(p)) return false;
  const w = dane && typeof dane === 'object' ? dane.plyty_sprawdzone : undefined;
  return w !== 1 && w !== 2;
}
function brakiTwardeDostawy(wymogi, dane, nasze) {
  const brakuje = [];
  if (wymogi.includes('podpis') && !dane.podpis) brakuje.push(nasze ? 'podpis' : 'podpis klienta');
  if (wymogi.includes('zdjecie') && !dane.zdjecia.length) brakuje.push('zdjęcie');
  if (wymogi.includes('notatka') && !dane.notatka) brakuje.push('notatka');
  if (wymogi.includes('dokument') && !dane.dokument) brakuje.push('numer zamówienia');
  return brakuje;
}

/* „Załadowane wczoraj” (właściciel 2026-12-01): dzień skończył się w naszym magazynie załadunkiem na jutro, a jutrzejsza
   trasa zaczyna się od tego samego miejsca. Serwer podaje przy takim punkcie `poprzedni_postoj` ({id, zamkniete_o, data,
   zdjec}); jeden przycisk zamyka punkt tamtymi zdjęciami (serwer sam je przypina i dopisuje notatkę dla biura).
   Czysta funkcja: napis i etykieta przycisku. */
function opisZaladowanegoWczesniej(pp, dataTrasy) {
  if (!pp || !pp.id) return null;
  const dzien = String(pp.data || pp.zamkniete_o || '').slice(0, 10);
  const godzina = samaGodzina(pp.zamkniete_o);
  let wczoraj = false;
  if (dataTrasy && /^\d{4}-\d{2}-\d{2}$/.test(dzien)) {
    const d = new Date(dataTrasy.slice(0, 10) + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    wczoraj = dataLokalna(d) === dzien;
  }
  const kiedy = wczoraj ? 'Wczoraj' : dzienNaEkranie(dzien);
  const ile = Number(pp.zdjec) || 0;
  return {
    tekst: `${kiedy}${godzina ? ' o ' + godzina : ''} zapisano tu postój ze zdjęciem${ile > 1 ? ` (${ile})` : ''}. `
      + 'Jeśli ładunek jest ten sam, nie rób zdjęcia drugi raz.',
    przycisk: 'Załadowane ' + (wczoraj ? 'wczoraj' : dzienNaEkranie(dzien)) + ' — zapisz postój',
  };
}

/* „Załaduję później” (10.12): na Mojej trasie, dopóki są odłożone pozycje — kierowca wraca do Załadunku, zanim dojedzie do
   tych dostaw. Lista nazw z trasy (z kopii w telefonie — działa bez zasięgu). */
function htmlPrzypomnieniaPozniej(trasa) {
  if (!trasa || trasa.status === 'odwolana' || typeof odlozonaNaPozniej !== 'function') return '';
  const lista = (Array.isArray(trasa.przystanki) ? trasa.przystanki : []).filter(odlozonaNaPozniej);
  if (!lista.length) return '';
  return `<div class="wstega uwaga" id="przypomnienie-pozniej" style="margin-top:10px">${ikonka('paczka')}Do załadowania później:
      <b>${escHtml(lista.map(x => x.klient_nazwa).join(', '))}</b>. Wpisz ${escHtml(lista.length === 1 ? 'numer' : 'numery')} na ekranie
      Załadunek, zanim tam dojedziesz.
      <div class="przyciski" style="margin-top:8px"><button type="button" id="btn-zaladunek-pozniej">${ikonka('paczka')}Załadunek</button></div>
    </div>`;
}

/* Przy postoju w naszym miejscu: lista „Do zabrania dodatkowo” z dostaw tej trasy, przy których nie ma jeszcze „Zabrane”
   (przypomnienie — nie blokuje postoju). „Zabrane” da się tu zaznaczyć, gdy pozycja ma już numer zamówienia. */
function htmlPrzypomnieniaDoZabrania(trasa) {
  if (typeof brakiZaladunku !== 'function') return '';
  const lista = ((trasa && Array.isArray(trasa.przystanki)) ? trasa.przystanki : [])
    .filter(x => x && !x.nasze && x.status === 'oczekuje' && brakiZaladunku(x).includes('zabrane'));
  if (!lista.length) return '';
  return `<div class="do-zabrania" id="d-do-zabrania">
      <div class="do-zabrania-tytul">${ikonka('paczka')}Do zabrania dodatkowo na tej trasie</div>
      ${lista.map(x => `<div class="do-zabrania-poz"><span><b>${escHtml(x.klient_nazwa)}</b>: ${
        escHtml(String(x.zabrac_opis || '').trim() || 'patrz zdjęcie przy dostawie')}</span>${x.numer_kierowcy
          ? `<button type="button" class="maly" data-zabrane-poz="${escHtml(x.id)}">${ikonka('haczyk')}Zabrane</button>` : ''}</div>`).join('')}
    </div>`;
}

function oknoDostarczone(p) {
  let podpisPole = null;
  const zdjecia = [];
  // We własnym magazynie nie ma komu podpisać odbioru ani kogo wpisać jako
  // odbierającego — to doładunek, nie dostawa. Zostaje zdjęcie i notatka.
  const nasze = !!p.nasze;
  // Trasa od 15.12 (web/wz.js); od 16.12 u klienta zdjęcie każdego WZ i ładunku, bez podpisu na telefonie (właściciel).
  // Stały zestaw (17.12, zestawKierowcy): na trasie z WZ zdjęcia WZ i jedno zdjęcie dostawy/załadunku zbiera pole WZ (wz.js,
  // według zestawu), notatkę — lista wymogów niżej. Bez zestawu (starszy program) jak dotąd: na trasie z WZ zasady WZ,
  // dawne wymogi punktu (podpis, zdjęcie, notatka, numer zamówienia) nie dochodzą, inaczej kierowca dostawał podwójne „zdjęcie”.
  const zestaw = typeof zestawKierowcy === 'function' ? zestawKierowcy(p, mojaTrasa) : null;   // bywa wyjmowana osobno (testy)
  const wz = typeof wzDostawy === 'function' ? wzDostawy(p, mojaTrasa, zestaw) : null;
  const wymogi = wz ? (zestaw ? zestaw.filter(w => w === 'notatka') : []) : wymogiPunktu(p);
  const plyty = pytaOPlyty(p);
  const zbierzDane = () => {
    const wart = id => (document.getElementById(id) || {}).value || '';
    const dane = {
      status: 'dostarczone',
      odebral: wart('d-odebral').trim(),
      notatka: wart('d-notatka').trim(),
      podpis: podpisPole && !podpisPole.pusty() ? podpisPole.obraz() : null,
      zdjecia: zdjecia.slice(),
    };
    if (nasze && wymogi.includes('dokument')) dane.dokument = wart('d-dokument').trim();
    // Pole opcjonalne zapisu: jest w nim tylko wtedy, gdy okno pytało o płyty i kierowca coś wybrał.
    if (plyty) {
      const wybrane = document.querySelector('input[name="d-plyty"]:checked');
      if (wybrane) dane.plyty_sprawdzone = Number(wybrane.value);
    }
    if (wz) wz.dane(dane);
    return dane;
  };
  const pokazBrakiTwarde = twarde => {
    const ramka = document.getElementById('d-braki');
    if (ramka) {
      ramka.textContent = 'Nie da się zakończyć — brakuje: ' + twarde.join(', ')
        + '. Uzupełnij to. Jeśli się nie da (np. aparat nie działa), wpisz powód w notatce i wybierz „Nie mogę zakończyć”.';
      ramka.style.display = '';
    }
    const wyjscie = document.getElementById('d-nie-moge');
    if (wyjscie) wyjscie.style.display = '';
    const wyborPlyt = document.getElementById('d-plyty');
    if (wyborPlyt) wyborPlyt.classList.toggle('brak', twarde.includes(NAPIS_BRAKU_PLYT));
    // Dymek tylko wtedy, gdy wstęgi nie ma: powtarzał jej treść i zasłaniał „Nie mogę zakończyć”.
    if (ramka) ramka.scrollIntoView({ block: 'nearest' });
    else komunikat('Brakuje: ' + twarde.join(', '), 'blad');
  };
  // Wyjście awaryjne: powód obowiązkowy (notatka), punkt zamyka się z napisem PREFIKS_BEZ_DOWODU, biuro widzi czerwony znacznik.
  const nieMoge = async () => {
    const dane = zbierzDane();
    const twarde = brakiTwardeDostawy(wymogi, dane, nasze);
    if (brakSprawdzeniaPlyt(p, dane)) twarde.push(NAPIS_BRAKU_PLYT);
    // Od 16.12 brakNumeru() jest puste — „Nie mogę zakończyć” zwalnia też ze zdjęć WZ (dawniej: numer musiał się zgadzać).
    if (wz && wz.brakNumeru().length) {
      wz.oznaczBrak();
      komunikat('Bez zgodnych WZ nie wydasz towaru — każdy WZ: zdjęcie albo numer z dokumentu (albo zapisz dostawę jako nieudaną). '
        + 'Nie masz WZ? Zadzwoń do biura po numer.', 'blad');
      return;
    }
    if (wz) twarde.push(...wz.braki(dane, nasze));
    const powodTekst = dane.notatka.replace(/^Bez dowodu:\s*/i, '').trim();
    if (powodTekst.length < 5) {
      komunikat('Wpisz w notatce powód (np. aparat nie działa)', 'blad');
      const poleNotatki = document.getElementById('d-notatka');
      if (poleNotatki) poleNotatki.focus();
      return;
    }
    if (!await potwierdz('Zakończyć bez pełnego dowodu?',
      'Biuro zobaczy czerwony znacznik braku dowodu i Twój powód: „' + powodTekst + '”. Brakuje: '
      + (twarde.length ? twarde.join(', ') : 'nic') + '.')) return;
    dane.notatka = PREFIKS_BEZ_DOWODU + powodTekst;
    if (brakSprawdzeniaPlyt(p, dane)) dane.plyty_sprawdzone = 0;      // biuro widzi: płyty NIE potwierdzone
    zamknijOkno();
    if (oknoDostarczone.odepnij) oknoDostarczone.odepnij();
    if (wz) wz.po(p);
    await zapiszDostawe(p, dane);
    try { await Kolejka.zapomnij(kluczSzkicu(p)); } catch (e) { /* trudno */ }
  };

  // Wczorajszy załadunek w tym samym miejscu — jeden przycisk zamiast drugiego zdjęcia tego samego ładunku.
  // Tylko pierwsza czynność dnia: gdy coś na tej trasie jest już zamknięte (np. drugi postój w tym samym magazynie w środku
  // dnia, kopia trasy bez zasięgu), przycisku nie ma — serwer i tak by tych zdjęć nie przypiął.
  const nicNieZamkniete = !((mojaTrasa && mojaTrasa.przystanki) || [])
    .some(x => x.status === 'dostarczone' || x.status === 'nieudane');
  const wczesniej = nasze && nicNieZamkniete
    ? opisZaladowanegoWczesniej(p.poprzedni_postoj, (mojaTrasa && mojaTrasa.data) || '') : null;
  // Decyzja 7.12: „Załadowane wczoraj” przejmuje wczorajsze potwierdzenie płyt; gdy wczoraj go nie było (pierwsze dni,
  // starsza wersja w telefonie), najpierw trzeba zaznaczyć pole niżej.
  const plytyWczoraj = !!p.poprzedni_postoj && Number(p.poprzedni_postoj.plyty_sprawdzone) === 1;
  const zaladowaneWczesniej = async () => {
    const dane = zbierzDane();
    if (brakSprawdzeniaPlyt(p, dane)) {
      if (plytyWczoraj) dane.plyty_sprawdzone = 1;
      else {
        const pole = document.getElementById('d-plyty');
        if (pole) { pole.classList.add('brak'); pole.scrollIntoView({ block: 'center' }); }
        komunikat('Najpierw zaznacz niżej, że płyty są sprawdzone — wczoraj nie było potwierdzenia', 'blad');
        return;
      }
    }
    // Trasa od 15.12: i tu numer WZ musi się zgadzać (zdjęcie albo wpis w oknie) — wczorajsze zdjęcia przechodzą, numer nie.
    if (wz && wz.brakNumeru(true).length) {
      wz.oznaczBrak();
      komunikat('Najpierw potwierdź każdy WZ — zdjęcie albo numer z dokumentu. Nie masz WZ? Zadzwoń do biura po numer.', 'blad');
      return;
    }
    // Właściciel 14.12: i przy „Załadowane wczoraj” rano jest jedno zdjęcie całego ładunku (ekran Załadunek).
    if (wz && mojaTrasa && !mojaTrasa.ladunek_zdjecie && !mojaTrasa.zdjecia_ladunku
        && !Number(await Kolejka.przypomnij('zdjecia-ladunku-' + mojaTrasa.id).catch(() => 0))) {
      komunikat('Najpierw zrób jedno zdjęcie całego ładunku — ekran Załadunek, „Zdjęcie ładunku”.', 'blad');
      return;
    }
    if (wz) wz.po(p, true);
    dane.zdjecia_z = p.poprzedni_postoj.id;      // serwer sprawdza go sam i przypina tamte zdjęcia
    zamknijOkno();
    if (oknoDostarczone.odepnij) oknoDostarczone.odepnij();
    await zapiszDostawe(p, dane);
    p.ile_zalacznikow = (p.ile_zalacznikow || 0) + (Number(p.poprzedni_postoj.zdjec) || 0);
    try { await Kolejka.zapomnij(kluczSzkicu(p)); } catch (e) { /* trudno */ }
  };

  okno({
    tytul: (nasze ? 'Postój: ' : 'Dostawa: ') + p.klient_nazwa,
    tresc: `
      ${wczesniej ? `<div class="wstega info" style="margin-bottom:12px">${escHtml(wczesniej.tekst)}${
          plyty ? (plytyWczoraj ? ' Wczorajsze potwierdzenie płyt przechodzi na dziś.' : ' Najpierw zaznacz niżej, że płyty są sprawdzone.') : ''}
        <button class="zielony duzy" id="d-zaladowane-wczesniej" type="button" style="margin-top:8px">${ikonka('haczyk')}${escHtml(wczesniej.przycisk)}</button>
      </div>` : ''}
      ${(!nasze && !wz && !zestaw) || wymogi.includes('podpis') ? `<label>${nasze ? 'Podpis' : 'Podpis klienta'}${wymogi.includes('podpis') ? ' <span class="slaby">(wymagany)</span>' : ''}
        <canvas class="pole-podpisu" id="d-podpis"></canvas>
      </label>
      <button class="maly" id="d-czysc-podpis" type="button">Wyczyść podpis</button>` : ''}
      ${nasze && wymogi.includes('dokument') ? `<label>Numer zamówienia <span class="slaby">(wymagany)</span>
        <input id="d-dokument" maxlength="60" value="${escHtml(p.dokument || '')}">
      </label>` : ''}
      ${plyty ? `<div class="wybor-plyt" id="d-plyty" role="radiogroup" aria-label="Płyty z tego miejsca">
        <label class="plaska pole-plyt"><input type="radio" name="d-plyty" value="1"><span>${TEKST_PLYT}</span></label>
        <label class="plaska pole-plyt"><input type="radio" name="d-plyty" value="2"><span>Nic stąd nie zabieram</span></label>
      </div>` : ''}
      ${plyty ? htmlPrzypomnieniaDoZabrania(mojaTrasa) : ''}
      ${wz ? wz.htmlWz() + wz.htmlLadunku() : `<label style="margin-top:16px">Zdjęcia <span class="slaby">(${wymogi.includes('zdjecie') ? 'wymagane co najmniej jedno — ' : ''}towar, dokument, miejsce)</span></label>
      ${przyciskAparatu('d-zdjecia')}
      <div class="miniatury" id="d-miniatury"></div>`}
      ${!nasze && !wz && wymogi.length ? `<div class="male slaby" style="margin-top:10px">${zestaw ? 'Wymagane' : 'Biuro prosi o'}: ${zestaw ? escHtml(napisZestawu(p, wymogi)) : wymogi.map(w => escHtml(w === 'podpis' ? 'podpis klienta' : (ETYKIETY_WYMOGOW[w] || w))).join(', ')}.</div>` : ''}
      <label style="margin-top:12px">Notatka <span class="slaby">(${wymogi.includes('notatka') ? (zestaw ? 'wymagana' : 'wymagana przez biuro') : 'nieobowiązkowa'})</span>
        <textarea id="d-notatka" placeholder="np. zostawione w magazynie od podwórza"></textarea>
      </label>
      <div class="wstega uwaga" id="d-braki" role="alert" style="display:none;margin-top:12px"></div>
      <button class="maly czerwony" id="d-nie-moge" type="button" style="display:none;margin-top:8px">${ikonka('ostrzezenie')}Nie mogę zakończyć</button>`,
    przyciski: [
      { napis: 'Anuluj', klik: async z => {
        if (oknoDostarczone.odepnij) oknoDostarczone.odepnij();
        try { await Kolejka.zapomnij(kluczSzkicu(p)); } catch (e) { /* trudno */ }
        z();
      } },
      { napis: nasze ? 'Zapisz postój' : 'Zapisz dostawę', ikona: 'haczyk', klasa: 'glowny', klik: async z => {
        const dane = zbierzDane();
        // Twardy wymóg (2026-11-26): bez wymaganych dowodów punktu nie da się zakończyć — zostaje okno z listą braków
        // i wyjściem „Nie mogę zakończyć” (powód w notatce). Zapis w kolejce bez zasięgu nie przepada: blokada działa tylko tu.
        const twarde = brakiTwardeDostawy(wymogi, dane, nasze);
        // Postój w naszym miejscu: bez wyboru „Sprawdzone — brak widocznych uszkodzeń…” / „Nic stąd nie zabieram” nie da się zapisać (7.12).
        if (brakSprawdzeniaPlyt(p, dane)) twarde.push(NAPIS_BRAKU_PLYT);
        if (wz) {
          const brakiWz = wz.braki(dane, nasze);
          twarde.push(...brakiWz);
          if (brakiWz.some(b => b.startsWith('zdjęcia WZ'))) wz.oznaczBrak();
        }
        if (twarde.length) { pokazBrakiTwarde(twarde); return; }
        // Ostrzeżenie o braku dowodu ma sens tylko przy dostawie do odbiorcy.
        // Przy własnym magazynie pokazywałoby się ZAWSZE, a ostrzeżenie, które
        // zawsze się pojawia, przestaje cokolwiek znaczyć.
        if (!nasze && !zestaw && !wymogi.length && !dane.podpis && !dane.zdjecia.length) {
          if (!await potwierdz('Brak dowodu dostawy',
            'Nie ma podpisu ani zdjęcia. Zapisać mimo to?')) return;
        }
        // Punkt z wymogami biura (u klienta od 25.11 domyślnie zdjęcie i notatka): miękkie ostrzeżenie o tym, czego brakuje
        // (nie blokuje — kierowca bywa w terenie).
        // Trasa z WZ (16.12): podpisu klienta nie ma — bez ostrzeżenia o nim.
        const brakuje = brakiDowoduDostawy(wymogi, dane, nasze);
        // 16.12: na trasie z WZ bez podpisu; 17.12: przy stałym zestawie podpisu nie ma nigdzie.
        if (wz || zestaw) brakuje.splice(0, brakuje.length, ...brakuje.filter(b => b !== 'podpis klienta'));
        if (brakuje.length && !await potwierdz('Brakuje: ' + brakuje.join(', '),
          'Biuro prosi o to przy tym punkcie. Zapisać mimo to?')) return;
        z();
        if (oknoDostarczone.odepnij) oknoDostarczone.odepnij();
        if (wz) wz.po(p);
        await zapiszDostawe(p, dane);
        // Brudnopis kasujemy DOPIERO po włożeniu dostawy do kolejki.
        try { await Kolejka.zapomnij(kluczSzkicu(p)); } catch (e) { /* trudno */ }
      } },
    ],
    poOtwarciu: async pole => {
      // Słuchacz z POPRZEDNIEGO okna dostawy (zamkniętego krzyżykiem, Escape albo podmienionego innym oknem) schodzi tu —
      // inaczej zapisywał szkic tamtego punktu z pól tego okna (audyt 2026-11-30, T10).
      if (oknoDostarczone.odepnij) oknoDostarczone.odepnij();
      const wyjscieAwaryjne = pole.querySelector('#d-nie-moge');
      if (wyjscieAwaryjne) wyjscieAwaryjne.onclick = nieMoge;
      const przyciskWczesniej = pole.querySelector('#d-zaladowane-wczesniej');
      if (przyciskWczesniej) przyciskWczesniej.onclick = zaladowaneWczesniej;
      // Wybór o płytach zdejmuje czerwoną ramkę; przypomnienie „Do zabrania” na tej trasie — „Zabrane” jednym dotknięciem.
      const wyborPlyt = pole.querySelector('#d-plyty');
      if (wyborPlyt) wyborPlyt.addEventListener('change', () => wyborPlyt.classList.remove('brak'));
      pole.querySelectorAll('[data-zabrane-poz]').forEach(b => b.onclick = async () => {
        const poz = ((mojaTrasa && mojaTrasa.przystanki) || []).find(x => String(x.id) === b.dataset.zabranePoz);
        if (!poz || !await zapiszZabrane(poz, mojaTrasa)) return;
        b.outerHTML = `<span class="do-zabrania-stan" style="margin:0">${ikonka('haczyk')}zabrane</span>`;
      });
      const plotno = pole.querySelector('#d-podpis');
      if (plotno) {
        podpisPole = Podpis.zaloz(plotno);
        pole.querySelector('#d-czysc-podpis').onclick = () => { podpisPole.wyczysc(); zapiszSzkic(); };
      }
      const wart = id => (pole.querySelector('#' + id) || {}).value || '';
      const zapiszSzkic = () => {
        const szkic = szkicZOkna({
          odebral: wart('d-odebral'), notatka: wart('d-notatka'),
          podpis: podpisPole && !podpisPole.pusty() ? podpisPole.obraz() : null,
          zdjecia: zdjecia,
        });
        // Pustego brudnopisu nie zapisujemy — inaczej samo otwarcie i zamknięcie
        // okna zostawiałoby wpis i fałszywy dopisek „niedokończone".
        const zadanie = szkicPusty(szkic)
          ? Kolejka.zapomnij(kluczSzkicu(p))
          : Kolejka.zapamietaj(kluczSzkicu(p), szkic);
        return zadanie.catch(() => { /* brak miejsca nie moze blokowac dostawy */ });
      };

      pole.querySelector('#d-zdjecia').onchange = async e => {
        await dodajZdjecia(e.target.files, zdjecia, pole.querySelector('#d-miniatury'), e.target);
        zapiszSzkic();
      };
      if (wz) wz.podlacz(pole, zdjecia, zapiszSzkic);     // 15.12: jedno zdjęcie ładunku (zastępuje) i pole WZ
      // Zapisujemy w czterech momentach, a NIE na zegarze: przepisywanie
      // kilku megabajtów zdjęć po każdym naciśnięciu klawisza zadławiłoby
      // tani telefon. 'visibilitychange' pokrywa przełączenie do aparatu.
      ['d-odebral', 'd-notatka'].forEach(id => {
        const p2 = pole.querySelector('#' + id);
        if (p2) p2.onblur = zapiszSzkic;
      });
      if (plotno) ['touchend', 'mouseup'].forEach(n => plotno.addEventListener(n, zapiszSzkic));
      // Pole notatki jest w każdym wariancie okna: gdy zniknęło z dokumentu, okno podmieniono innym — słuchacz schodzi sam.
      const znakOkna = pole.querySelector('#d-notatka');
      const odepnij = () => {
        document.removeEventListener('visibilitychange', naSchowanie);
        if (oknoDostarczone.odepnij === odepnij) oknoDostarczone.odepnij = null;
      };
      const naSchowanie = () => {
        if (!znakOkna || !znakOkna.isConnected) { odepnij(); return; }
        if (document.hidden) zapiszSzkic();
      };
      document.addEventListener('visibilitychange', naSchowanie);
      oknoDostarczone.odepnij = odepnij;

      // Odtworzenie tego, co zostało po poprzednim razie.
      let szkic = null;
      try { szkic = await Kolejka.przypomnij(kluczSzkicu(p)); } catch (e) { szkic = null; }
      if (szkicPusty(szkic)) return;
      const wstaw = (id, wartosc) => {
        const p2 = pole.querySelector('#' + id);
        if (p2 && wartosc) p2.value = wartosc;
      };
      wstaw('d-odebral', szkic.odebral);
      wstaw('d-notatka', szkic.notatka);
      (szkic.zdjecia || []).forEach(z => zdjecia.push(z));
      if (wz && zdjecia.length > 1) zdjecia.length = 1;          // 15.12: jedno zdjęcie ładunku
      if (zdjecia.length) await dodajZdjecia([], zdjecia, pole.querySelector('#d-miniatury'), null);
      if (podpisPole && szkic.podpis) podpisPole.wstaw(szkic.podpis);
      const wstega = document.createElement('div');
      wstega.className = 'wstega info';
      wstega.textContent = 'Odzyskano to, co było wpisane wcześniej — sprawdź i zapisz.';
      pole.insertBefore(wstega, pole.firstChild);
    },
  });
}

function oknoNieudanej(p) {
  const zdjecia = [];
  let powod = '';
  const powody = powodyNieudanych();

  okno({
    tytul: 'Nieudana dostawa: ' + p.klient_nazwa,
    tresc: `
      <label>Co się stało? <span style="color:var(--czerwony)">*</span></label>
      <div class="chipy" id="n-powody">
        ${powody.map(x => `<button type="button" class="chip" data-powod="${escHtml(x)}">${escHtml(x)}</button>`).join('')}
      </div>
      <label style="margin-top:10px">Inny powód
        <input id="n-inny" placeholder="wpisz własny">
      </label>
      <label>Opis <span class="slaby">(co powiedzieć biuru)</span>
        <textarea id="n-notatka" placeholder="np. brama zamknięta, telefon nie odbiera, umówione na jutro"></textarea>
      </label>
      <label>Zdjęcie <span class="slaby">(nieobowiązkowe — bywa dowodem)</span></label>
      ${przyciskAparatu('n-zdjecia')}
      <div class="miniatury" id="n-miniatury"></div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz nieudaną', klasa: 'czerwony', klik: async z => {
        const inny = document.getElementById('n-inny').value.trim();
        const wybrany = inny || powod;
        if (!wybrany) { komunikat('Wybierz albo wpisz powód', 'blad'); return; }
        z();
        await zapiszDostawe(p, {
          status: 'nieudane', powod: wybrany,
          notatka: document.getElementById('n-notatka').value.trim(),
          zdjecia: zdjecia.slice(),
        });
      } },
    ],
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-powod]').forEach(b => b.onclick = () => {
        pole.querySelectorAll('[data-powod]').forEach(x => x.classList.remove('wybrany'));
        b.classList.add('wybrany');
        powod = b.dataset.powod;
      });
      pole.querySelector('#n-zdjecia').onchange = e =>
        dodajZdjecia(e.target.files, zdjecia, pole.querySelector('#n-miniatury'), e.target);
    },
  });
}

/* Wejście aparatu jako duży przycisk „📷 Zrób zdjęcie” (Załadunek, Dostawa,
   Nieudana dostawa). Goły <input type="file"> pokazywał „Wybierz pliki / Nie
   wybrano pliku” małym guzikiem w rogu — kierowca w rękawicach nie trafiał,
   a napis nic mu nie mówił. Input zostaje (ukryty w etykiecie): `capture`
   otwiera aparat od razu, `multiple` pozwala dodać kilka zdjęć naraz.       */
function przyciskAparatu(id) {
  return `<label class="przycisk-aparatu">${ikonka('aparat')}Zrób zdjęcie
        <input type="file" class="ukryty" id="${id}" accept="image/*" capture="environment" multiple></label>`;
}

async function dodajZdjecia(pliki, zbior, pojemnik, wejscie) {
  // Limit 8 zdjęć na punkt: nadmiar odpadał po cichu — teraz kierowca wie, że część nie weszła (recenzja 2026-11-25, D1).
  const miejsce = Math.max(0, 8 - zbior.length);
  if (Array.from(pliki).length > miejsce) {
    komunikat(miejsce ? `Dodano ${miejsce} z ${Array.from(pliki).length} zdjęć — na jednym punkcie jest limit 8.`
      : 'Na jednym punkcie jest limit 8 zdjęć.', 'blad');
  }
  for (const plik of Array.from(pliki).slice(0, miejsce)) {
    try {
      const maly = await zmniejszZdjecie(plik);
      zbior.push(maly);
    } catch (e) {
      komunikat(poLudzku(e), 'blad');
    }
  }
  if (wejscie) wejscie.value = '';
  pojemnik.innerHTML = zbior.map((z, i) =>
    `<div class="miniatura"><img src="${z}" alt=""><button type="button" data-usun="${i}" aria-label="Usuń zdjęcie">${ikonka('zamknij')}</button></div>`).join('');
  pojemnik.querySelectorAll('[data-usun]').forEach(b => b.onclick = async () => {
    // Zdjęcie zrobione w aplikacji nie trafia do galerii telefonu — skasowane
    // znaczy: wróć pod rampę. Dlatego pytamy, mimo że to jedno dotknięcie.
    if (!await potwierdz('Usunąć to zdjęcie?', 'Nie ma go w galerii telefonu.')) return;
    zbior.splice(Number(b.dataset.usun), 1);
    dodajZdjecia([], zbior, pojemnik, null);
  });
}

/* Zapis idzie do kolejki, a ekran maluje wynik natychmiast — kierowca nie
   czeka na siec ani sekundy.                                                */
async function zapiszDostawe(p, dane) {
  // Kolejność ma znaczenie. Pytanie o GPS potrafi wisieć kilka sekund (a przy
  // pierwszym pytaniu o zgodę — dowolnie długo), a przez ten czas podpis
  // i zdjęcia istniałyby wyłącznie w pamięci karty przeglądarki. Najpierw
  // więc zapis do kolejki, położenie dopisujemy potem i tylko jeśli zdąży.
  // `trasa` = zlecenie, na którym zapis powstał. Gdy biuro w tym czasie
  // przeniesie punkt (inny kierowca, zaległe, nowy dzień), serwer po tym
  // poznaje spóźniony dowód i przyjmuje go zamiast odrzucić jako cudzy.
  const op = await doKolejki(Object.assign({
    typ: 'dostawa', przystanek: p.id, trasa: p.trasa || (mojaTrasa ? mojaTrasa.id : null),
    czas: czasTeraz(),
  }, dane), dane.status === 'oczekuje' ? 'Punkt otwarty ponownie' : 'Zapisane');

  biezacePolozenie().then(polozenie => {
    if (polozenie) Kolejka.uzupelnij(op.uuid, { lat: polozenie.lat, lon: polozenie.lon });
  });

  Object.assign(p, {
    status: dane.status, powod: dane.powod || '', notatka: dane.notatka || '',
    odebral: dane.odebral || '', zamkniete_o: dane.status === 'oczekuje' ? null : czasTeraz(),
    przyjeto_o: null, do_przyjecia: dane.status === 'oczekuje' ? 0 : 1,     // nowy zapis czeka na przyjęcie biura
    ile_zalacznikow: (p.ile_zalacznikow || 0) +
      (dane.podpis ? 1 : 0) + ((dane.zdjecia || []).length),
  });
  if (mojaTrasa) {
    stan.pokazNastepny = true;      // po przerysowaniu przewin do kolejnego punktu
    if (mojaTrasa.status === 'planowana' && dane.status !== 'oczekuje') mojaTrasa.status = 'w_toku';
    await Kolejka.zapamietaj('moja-trasa-' + mojaTrasa.data, mojaTrasa);
    pokazEkran('moja', { data: mojaTrasa.data, zPamieci: true });
    // Reakcja na dostawę zamkniętą w oknie / po oknie / całą trasę na czas; nieudana dostawa — bez reakcji (reakcje-trasy.js).
    if (window.ReakcjeTras && dane.status === 'dostarczone') { try { ReakcjeTras.poZamknieciu(mojaTrasa, p, dane.status); } catch (e) { /* bez reakcji */ } }
  }
}

function biezacePolozenie() {
  return new Promise(zwroc => {
    if (!navigator.geolocation) return zwroc(null);
    navigator.geolocation.getCurrentPosition(
      p => zwroc({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => zwroc(null),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 });
  });
}

/* ------------------------------------------------- udostepnianie polozenia
   Od 7.12.2026 funkcji nie ma (właściciel: „Mamy IKOL, więc nie potrzebujemy tej funkcji wcale”): nie ma przycisku
   „Udostępniaj położenie” i nic w telefonie nie zaczyna zbierać położenia. Zostaje tylko WYŁĄCZENIE — tą samą ścieżką
   co dawne „Wyłącz położenie” (ten sam klucz 'sledzenie'), żeby telefon, który miał je włączone, przestał po wczytaniu
   tej wersji (na dole pliku). Serwer dalej przyjmuje zapisy `pozycje` (stare telefony przed odświeżeniem), zapisany
   ślad zostaje. Położenie przy zamknięciu dostawy i ostrzeżenie „km od bazy” (biezacePolozenie) to co innego — bez zmian. */

let obserwator = null;
let zegarPozycji = null;
let buforPozycji = [];

function sledzenieWlaczone() { return Pamiec.czytaj('sledzenie') === '1'; }

/* Wyłączenie udostępniania: start aplikacji (telefon z włączonym udostępnianiem sprzed 7.12) i „Zakończ pracę” (T-49).
   Ten sam klucz 'sledzenie' w pamięci telefonu; ewentualna resztka punktów idzie do kolejki jak dotąd. Zwraca, czy było
   włączone. */
function wylaczSledzenie() {
  const bylo = sledzenieWlaczone();
  Pamiec.usun('sledzenie');
  zatrzymajSledzenie();
  return bylo;
}

function zatrzymajSledzenie() {
  if (obserwator !== null) { navigator.geolocation.clearWatch(obserwator); obserwator = null; }
  if (zegarPozycji !== null) { clearInterval(zegarPozycji); zegarPozycji = null; }
  oproznijBuforPozycji();
}

function oproznijBuforPozycji() {
  if (!buforPozycji.length) return;
  const punkty = buforPozycji.splice(0, buforPozycji.length);
  doKolejki({ typ: 'pozycje', trasa: mojaTrasa ? mojaTrasa.id : null, punkty, zrodlo: 'telefon' });
}

/* --------------------------------------------------------- raport pracy */

/* Podział godzin dnia pod formularzem raportu (decyzja właściciela 2026-11-23): razem, w tym trasy, inna praca
   i pozostały czas (czekanie, postój). Liczy serwer; przerwa z formularza zmienia tylko „razem” i „pozostały czas”. */
function htmlPodzialuDnia(pz, czekajace, przerwa) {
  let wynik = '<b>Czas pracy w ciągu dnia</b>';
  if (!pz) {
    wynik += '<div class="male slaby">Brak połączenia — podział czasu pokaże się po odzyskaniu sieci.</div>';
  } else if (pz.brak) {
    wynik += '<div class="male slaby">Trasy tego dnia nie mają jeszcze startu. Załadunek, przygotowanie auta lub rozładunek '
      + 'po powrocie dopisz jako inną pracę — wlicza się do godzin.</div>';
  } else if (pz.razem_min == null) {
    wynik += '<div class="male" style="color:var(--czerwony)">Godziny dnia nie dają sensownej sumy (przerwa dłuższa niż dzień '
      + 'albo ponad 24 h) — sprawdź wpisy i przerwę.</div>';
  } else {
    const razem = Math.max(0, pz.rozpietosc_min - przerwa);
    const pozostale = Math.max(0, razem - pz.trasy_min - pz.inna_min);
    wynik += `<div>Razem w pracy: <b>${godzinyMinuty(razem)}</b>
        <span class="male slaby">(${escHtml(pz.start)}–${escHtml(pz.koniec)}${przerwa ? ', minus przerwa ' + przerwa + ' min' : ''})</span></div>
      <div class="male">w tym trasy ${godzinyMinuty(pz.trasy_min)} · inna praca ${godzinyMinuty(pz.inna_min)} ·
        pozostały czas ${godzinyMinuty(pozostale)}${pz.w_toku ? ' · <span class="slaby">trasa trwa, koniec dnia jeszcze nie jest znany</span>' : ''}</div>`;
  }
  const wpisy = (pz && pz.wpisy) || [];
  wynik += wpisy.map(x => `<div class="male" style="display:flex; align-items:center; gap:8px; margin-top:6px">
      <span style="flex:1">${escHtml(x.nazwa)} ${escHtml(x.od)}–${escHtml(x.do)}${x.notatka ? ' · ' + escHtml(x.notatka) : ''}</span>
      <button type="button" class="maly" data-usun-wpis="${x.id}" aria-label="Usuń wpis">${ikonka('zamknij')}</button></div>`).join('');
  wynik += (czekajace || []).map(x => `<div class="male slaby" style="margin-top:6px">${escHtml(NAZWY_INNEJ_PRACY[x.rodzaj] || 'Inna praca')}
      ${escHtml(x.od)}–${escHtml(x.do)} — wyślę, gdy wróci zasięg (suma przeliczy się po wysłaniu)</div>`).join('');
  return wynik + `<button type="button" id="r-dodaj-prace" style="margin-top:10px">${ikonka('plus')}Dodaj inną pracę</button>`;
}

const NAZWY_INNEJ_PRACY = { zaladunek: 'Załadunek', przygotowanie_auta: 'Przygotowanie auta',
  rozladunek: 'Rozładunek po powrocie', inne: 'Inna praca' };

/* Wpis „inna praca” jednym oknem: rodzaj, od, do. Idzie kolejką telefonu, więc działa bez zasięgu. */
function oknoInnejPracy(data, poZapisie) {
  let rodzaj = '';
  okno({
    tytul: 'Inna praca',
    ikona: 'plus',
    tresc: `
      <label>Rodzaj pracy <span style="color:var(--czerwony)">*</span></label>
      <div class="chipy" id="ip-rodzaje">
        ${Object.keys(NAZWY_INNEJ_PRACY).map(k => `<button type="button" class="chip" data-rodzaj="${k}">${
          escHtml(NAZWY_INNEJ_PRACY[k])}</button>`).join('')}
      </div>
      <div class="dwie">
        <label>Od<input type="time" id="ip-od"></label>
        <label>Do<input type="time" id="ip-do" value="${godzinaTeraz()}"></label>
      </div>
      <label>Notatka <span class="slaby">(nieobowiązkowa)</span>
        <input id="ip-notatka" maxlength="200" placeholder="np. awaria wózka, czekanie na dokumenty">
      </label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Dodaj', ikona: 'plus', klasa: 'glowny', klik: async z => {
        const od = document.getElementById('ip-od').value, doGodz = document.getElementById('ip-do').value;
        if (!rodzaj) { komunikat('Wybierz rodzaj pracy', 'blad'); return; }
        if (!od || !doGodz || od === doGodz) { komunikat('Wpisz godziny od i do', 'blad'); return; }
        z();
        await doKolejki({ typ: 'praca_inna', data, od, do: doGodz, rodzaj,
          notatka: document.getElementById('ip-notatka').value.trim(), czas: czasTeraz() }, 'Dopisane do czasu pracy');
        await poZapisie();
      } },
    ],
    poOtwarciu: pole => pole.querySelectorAll('[data-rodzaj]').forEach(b => b.onclick = () => {
      pole.querySelectorAll('[data-rodzaj]').forEach(x => x.classList.remove('wybrany'));
      b.classList.add('wybrany');
      rodzaj = b.dataset.rodzaj;
    }),
  });
}

/* Raport pracy kierowcy. Biuro ma swoje raporty w Statystykach (#raporty biura przekierowuje app.js → STARE_EKRANY). */
EKRANY.raporty = {
  tytul: 'Raport pracy',
  async rysuj(pole, param) {
    const data = param.data || dzisiaj();
    let moj = null;
    try {
      const w = await API.get(`/api/raporty?od=${data}&do=${data}`);
      moj = w[0] || null;
      await Kolejka.zapamietaj('raport-' + data, moj);
    } catch (e) {
      moj = await Kolejka.przypomnij('raport-' + data);
    }
    // Pięć z ośmiu pól program potrafi wypisać sam: bus i godziny z trasy tego
    // dnia, licznik na start z ostatniego raportu tego auta. Raport pisany po
    // dziesięciu godzinach w busie inaczej bywa niedbały albo żaden.
    let podpowiedz = {};
    if (!moj) {
      podpowiedz = await API.get('/api/raporty/podpowiedz?data=' + data).catch(() => ({}));
    }
    const w = moj || {
      pojazd: podpowiedz.pojazd || null,
      start_o: podpowiedz.start_o || '',
      koniec_o: podpowiedz.koniec_o || '',
      km_start: podpowiedz.km_start != null ? podpowiedz.km_start : null,
      przerwa_min: 0, km_koniec: null, paliwo_l: null, paliwo_pln: null,
      usterki: '', uwagi: '',
      _podpowiedziane: true,
    };
    const busy = stan.pojazdy.filter(p => p.aktywny);
    let podzial = await API.get('/api/raporty/podzial?data=' + data).catch(() => null);

    pole.innerHTML = `
      <div class="karta">
        <div class="karta-gora"><h2>Dzień pracy</h2>
          <input type="date" id="r-data" value="${data}" style="width:auto" aria-label="Dzień pracy — wybierz datę">
        </div>
        ${w._podpowiedziane && (w.pojazd || w.start_o || w.km_start != null) ? `
          <div class="wstega info">Część pól jest już wypełniona — auto i godziny z dzisiejszej
            trasy, licznik na start z ostatniego raportu tego auta. Sprawdź i popraw,
            jeśli coś się nie zgadza.</div>` : ''}
        <div class="dwie">
          <label>Auto
            <select id="r-pojazd">
              <option value="">— nie wybrano —</option>
              ${busy.map(b => `<option value="${b.id}" ${w.pojazd === b.id ? 'selected' : ''}>
                ${escHtml(b.nazwa)}${b.rejestracja ? ' · ' + escHtml(b.rejestracja) : ''}</option>`).join('')}
            </select>
          </label>
          <label>Przerwa (minuty)
            <input type="number" id="r-przerwa" min="0" max="600" placeholder="0"
              value="${w._podpowiedziane ? '' : (w.przerwa_min || 0)}">
          </label>
          <label>Start pracy
            <input type="time" id="r-start" value="${escHtml(w.start_o || '')}">
            <button type="button" id="r-teraz-start" style="margin-top:6px">Wstaw teraz</button>
          </label>
          <label>Koniec pracy
            <input type="time" id="r-koniec" value="${escHtml(w.koniec_o || '')}">
            <button type="button" id="r-teraz-koniec" style="margin-top:6px">Wstaw teraz</button>
          </label>
          <label>Licznik na start (km)
            <input type="number" id="r-km-start" inputmode="numeric" value="${w.km_start != null ? w.km_start : ''}">
          </label>
          <label>Licznik na koniec (km)
            <input type="number" id="r-km-koniec" inputmode="numeric" value="${w.km_koniec != null ? w.km_koniec : ''}">
          </label>
          <label>Zatankowano (litry)
            <input type="number" step="0.01" id="r-paliwo-l" inputmode="decimal" value="${w.paliwo_l != null ? w.paliwo_l : ''}">
          </label>
          <label>Zatankowano (zł)
            <input type="number" step="0.01" id="r-paliwo-pln" inputmode="decimal" value="${w.paliwo_pln != null ? w.paliwo_pln : ''}">
          </label>
        </div>
        <label>Usterki auta <span class="slaby">(co nie działa, co wymienić)</span>
          <textarea id="r-usterki" placeholder="np. świeci kontrolka oleju, przetarta wycieraczka">${escHtml(w.usterki || '')}</textarea>
        </label>
        <label>Uwagi z dnia
          <textarea id="r-uwagi" placeholder="np. korek na obwodnicy, klient przesunął dostawę">${escHtml(w.uwagi || '')}</textarea>
        </label>
        <div id="r-podsumowanie" class="wstega info"></div>
        <div id="r-podzial" class="karta scisla"></div>
        <button class="glowny duzy" id="r-zapisz">Zapisz raport</button>
      </div>`;

    const licz = () => {
      const s = pole.querySelector('#r-start').value, k = pole.querySelector('#r-koniec').value;
      const kms = Number(pole.querySelector('#r-km-start').value);
      const kmk = Number(pole.querySelector('#r-km-koniec').value);
      const przerwa = Number(pole.querySelector('#r-przerwa').value) || 0;
      const czesci = [];
      if (s && k) {
        // Ta sama kolejność co w godziny_pracy() w trasex.py: najpierw prostujemy
        // zmianę przez północ na samej różnicy godzin, dopiero potem odejmujemy
        // przerwę. Odwrotnie literówka w przerwie (300 zamiast 30) pokazywałaby
        // 21 godzin pracy, a serwer i tak by taki raport odrzucił.
        let minuty = (new Date('2000-01-01T' + k) - new Date('2000-01-01T' + s)) / 60000;
        if (minuty < 0) minuty += 1440;
        minuty -= przerwa;
        czesci.push(minuty < 0
          ? '<b style="color:var(--czerwony)">Przerwa jest dłuższa niż czas pracy</b>'
          : `Czas pracy: <b>${liczbaPl((minuty / 60).toFixed(2))} h</b>`);
      }
      if (kms && kmk && kmk >= kms) czesci.push(`Przejechane: <b>${kmk - kms} km</b>`);
      pole.querySelector('#r-podsumowanie').innerHTML = czesci.join(' &nbsp;·&nbsp; ') ||
        'Uzupełnij godziny i licznik, żeby zobaczyć podsumowanie.';
    };
    ['#r-start', '#r-koniec', '#r-km-start', '#r-km-koniec', '#r-przerwa']
      .forEach(s => pole.querySelector(s).oninput = licz);
    licz();

    // Podział dnia: trasy, inna praca (wpisy kierowcy) i pozostały czas. Tylko informacja — zapisują się pola formularza.
    let wpisyCzekajace = [];
    const rysujPodzial = () => {
      const przerwa = Number(pole.querySelector('#r-przerwa').value) || 0;
      pole.querySelector('#r-podzial').innerHTML = htmlPodzialuDnia(podzial, wpisyCzekajace, przerwa);
      pole.querySelectorAll('[data-usun-wpis]').forEach(b => b.onclick = async () => {
        if (!await potwierdz('Usunąć ten wpis?', 'Czas pracy dnia policzy się od nowa.')) return;
        await doKolejki({ typ: 'praca_inna', usun: Number(b.dataset.usunWpis) }, 'Wpis usunięty');
        await odswiezPodzial();
      });
      pole.querySelector('#r-dodaj-prace').onclick = () => oknoInnejPracy(data, odswiezPodzial);
    };
    // Podpowiedź godzin jest z całego dnia: po dopisaniu pracy zmieniamy tylko pola, których kierowca nie ruszył.
    const sugestia = { start: w.start_o || '', koniec: w.koniec_o || '' };
    const odswiezPodzial = async () => {
      wpisyCzekajace = (await Kolejka.lista()).filter(o => o.typ === 'praca_inna' && !o.usun && o.data === data
        && (!stan.uz || o.uzytkownik === stan.uz.id));
      podzial = await API.get('/api/raporty/podzial?data=' + data).catch(() => podzial);
      const nowa = w._podpowiedziane
        ? await API.get('/api/raporty/podpowiedz?data=' + data).catch(() => null) : null;
      if (nowa) {
        const s = pole.querySelector('#r-start'), k = pole.querySelector('#r-koniec');
        if (s.value === sugestia.start) s.value = nowa.start_o || '';
        if (k.value === sugestia.koniec) k.value = nowa.koniec_o || '';
        sugestia.start = nowa.start_o || '';
        sugestia.koniec = nowa.koniec_o || '';
      }
      licz();
      rysujPodzial();
    };
    pole.querySelector('#r-przerwa').addEventListener('input', rysujPodzial);
    odswiezPodzial();

    pole.querySelector('#r-data').onchange = e => pokazEkran('raporty', { data: e.target.value });
    pole.querySelector('#r-teraz-start').onclick = () => {
      pole.querySelector('#r-start').value = godzinaTeraz(); licz();
    };
    pole.querySelector('#r-teraz-koniec').onclick = () => {
      pole.querySelector('#r-koniec').value = godzinaTeraz(); licz();
    };
    pole.querySelector('#r-zapisz').onclick = async () => {
      const kms = pole.querySelector('#r-km-start').value;
      const kmk = pole.querySelector('#r-km-koniec').value;
      if (kms && kmk && Number(kmk) < Number(kms)) {
        komunikat('Licznik na koniec nie może być mniejszy niż na start', 'blad');
        return;
      }
      const wpisane = {
        typ: 'raport', data,
        pojazd: pole.querySelector('#r-pojazd').value || null,
        start_o: pole.querySelector('#r-start').value,
        koniec_o: pole.querySelector('#r-koniec').value,
        // Surowy tekst pola: „0” wpisane przez kierowcę poprawia przerwę na zero,
        // a puste pole (formularz bez zasięgu) zostawia tę zapisaną w biurze.
        przerwa_min: pole.querySelector('#r-przerwa').value,
        km_start: kms || null, km_koniec: kmk || null,
        paliwo_l: pole.querySelector('#r-paliwo-l').value || null,
        paliwo_pln: pole.querySelector('#r-paliwo-pln').value || null,
        usterki: pole.querySelector('#r-usterki').value.trim(),
        uwagi: pole.querySelector('#r-uwagi').value.trim(),
      };
      await doKolejki(wpisane, 'Raport zapisany');
      // Raport, jako jedyny ekran, nie zapamiętywał tego, co wpisano. Bez
      // zasięgu formularz wracał pusty, kierowca uznawał że zapis przepadł
      // i wpisywał wszystko od nowa — byle jak albo wcale.
      await Kolejka.zapamietaj('raport-' + data, {
        data, pojazd: Number(wpisane.pojazd) || null,
        start_o: wpisane.start_o, koniec_o: wpisane.koniec_o,
        przerwa_min: Number(wpisane.przerwa_min) || 0,
        km_start: wpisane.km_start != null ? Number(wpisane.km_start) : null,
        km_koniec: wpisane.km_koniec != null ? Number(wpisane.km_koniec) : null,
        paliwo_l: wpisane.paliwo_l != null ? Number(wpisane.paliwo_l) : null,
        paliwo_pln: wpisane.paliwo_pln != null ? Number(wpisane.paliwo_pln) : null,
        usterki: wpisane.usterki, uwagi: wpisane.uwagi,
      });
    };
  },
};

/* Udostępnianie położenia z telefonu wyłączone na stałe (7.12.2026, jest IKOL): telefon, który miał je włączone,
   wyłącza je przy wczytaniu aplikacji — dawniej w tym miejscu startowało zbieranie położenia. */
if (sledzenieWlaczone()) wylaczSledzenie();
