/* Hala — wspólne działania wszystkich aplikacji hali (D55, prośby właściciela 2026-10-13). Dla Lidera, UR, KJ i Panelu.

     HalaDzwieki.zagraj('awaria' | 'pilne', mocno?)    // dwa RÓŻNE dźwięki (GKDzwieki z gk-dzwieki.js — ładowany wcześniej)
     HalaDzwieki.sledz(hala, { awarie: true, zlecenia: () => ({ dzial, linia? }), wlaczony: () => bool })
     HalaDzialania.historia(hala, 'zlecenie', id)      // okno: kto, kiedy, notatki i zdjęcia — cała droga zlecenia
     HalaDzialania.zglos(hala, { maszyna?, dzial })     // zgłoszenie nieprawidłowości do kierownika zakładu
     HalaDzialania.odlozNarzedzia(hala)                 // mistrz: zużyte narzędzia w miejscu odbioru, ze zdjęciem
     HalaDzialania.skanujMaszyne(hala, opcje)           // skan QR → „Wykonaj zlecenie / Zgłoś awarię / Zgłoś nieprawidłowość”

   Okna to <dialog class="hala-okno"> (hala.css) — jedno wyglądające tak samo w każdej aplikacji. Zapis wyłącznie przez
   hala.js (hala.zapisz, hala.dodajPlik), więc działa też bez sieci (kolejka telefonu). Czyste funkcje (testy:
   wspolne/testy/reduktor-testy.js): HalaDzialania.wierszeHistorii, HalaDzialania.zadaniaMaszyny. */
(function (global) {
  'use strict';

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = () => global.Hala;
  /* Ikona liniowa z gk-ikony.js przed napisem (ta sama funkcja co w zlecenia.js); bez załadowanego pliku — nic. */
  const ikona = (nazwa, rozmiar) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar || 18)
    ? `<span class="hala-ikona">${global.GKIkony.html(nazwa, rozmiar || 18)}</span>` : '');
  /* Brak połączenia: hala.js rzuca goły TypeError (bez e.kod), błąd limitu czasu albo odpowiedź spoza huba (e.odHuba === false).
     Ta sama reguła co HalaKonto.bezSieci (konto.js) — dawne `e.kod === 0` nie zachodziło nigdy i bez sieci było „Failed to fetch”. */
  const bezSieci = e => (global.HalaKonto && global.HalaKonto.bezSieci ? global.HalaKonto.bezSieci(e)
    : !e || e instanceof TypeError || !e.kod || e.odHuba === false);

  // ================================================================ dźwięki

  /* Dźwięki gra wspólny GKDzwieki (gk-dzwieki.js — miękkie dzwonki jak powiadomienia w telefonie, właściciel 2026-10-16:
     „mniej jak 8-bitowe gry, a faktyczne powiadomienia”). Dwa sygnały da się rozróżnić bez patrzenia (D55: „to mają
     być 2 osobne dźwięki”): AWARIA — szybki dzwonek alarmowy (zatrzymanie — gęściej, trzy serie), PILNE ZADANIE —
     „ding-dong” jak dzwonek do drzwi. Tu zostaje tylko zgodność wstecz: zagraj('awaria', mocno). */
  const G = () => global.GKDzwieki;
  const kontekst = () => (G() ? G().kontekst() : null);
  function odblokuj() { if (G()) G().odblokuj(); }

  /* rodzaj: 'awaria' | 'pilne' (albo inny rodzaj GKDzwieki: info, sukces, blad, zatrzymanie); mocno = zatrzymanie.
     Zwraca, czy zagrało (false = brak dźwięku albo jeszcze nie odblokowany — aplikacja pokazuje pasek „dotknij”). */
  function zagraj(rodzaj, mocno) {
    if (!G()) return false;
    return G().zagraj(rodzaj === 'awaria' && mocno ? 'zatrzymanie' : rodzaj);
  }
  const gotowy = () => !!G() && G().gotowy();
  const WZORY = { get awaria() { return G() && G().RODZAJE.awaria; }, get pilne() { return G() && G().RODZAJE.pilne; } };

  /* Słucha hali: NOWA awaria (zgłoszona, nie przeze mnie) → syrena; NOWE pilne zlecenie dla mnie albo mojego działu
     → gong. Przy starcie i po zalogowaniu nic nie gra (to, co już było, człowiek widzi na liście). opcje.zlecenia() —
     jak w HalaZlecenia.sledz ({dzial, linia?, linie?}); null = bez gongu. opcje.wlaczony() — przełącznik aplikacji.
     opcje.bhp (D59, Panel kierownika): NOWE zgłoszenie BHP rodzaju pilnego (incydent, sytuacja potencjalnie wypadkowa —
     „pilne” w stałej rodzaje_bhp) → gong; aplikacja musi czytać typ „bhp_zgloszenie”. */
  function sledz(hala, opcje) {
    const o = opcje || {};
    const znane = new Set();
    const TYPY = ['awaria', 'zlecenie', 'bhp_zgloszenie'];
    const dopisz = () => { for (const t of TYPY) for (const x of (hala.obiekty(t) || [])) znane.add(`${t}|${x.id}|${x.status}`); };
    hala.na('sesja', () => { znane.clear(); dopisz(); });
    hala.na('zmiana', ({ typ, id, obiekt }) => {
      // Pełne wczytanie: zbiór od nowa — inaczej na monitorze z sesją na 90 dni rósłby o każdy dawny stan każdego obiektu.
      if (typ === '*') { znane.clear(); dopisz(); return; }
      if (!TYPY.includes(typ) || !obiekt) return;
      const klucz = `${typ}|${id}|${obiekt.status}`;
      if (znane.has(klucz)) return;
      znane.add(klucz);
      if (obiekt._oczekuje) return;            // własny zapis z tego telefonu
      const d = obiekt.dane || {};
      // Okno dzwonka (2026-12-10): każde zdarzenie, które daje sygnał, trafia też na listę „Powiadomienia” — także przy wyciszonym
      // dźwięku w Panelu (wyciszenie dotyczy dźwięku, nie listy).
      const wpis = (rodzaj, tytul, pilne) => {
        if (global.HalaKonto && global.HalaKonto.dodajPowiadomienie) {
          // Zadanie: ten sam klucz co w HalaZlecenia.sledz (zlecenia.js) — jedno zadanie to jeden wpis, nie dwa.
          const kluczWpisu = rodzaj === 'zlecenie' ? `zlecenie|${id}|${d.czas_zwrotu || ''}|${d.czas_przekazania || ''}` : klucz;
          global.HalaKonto.dodajPowiadomienie(hala, { klucz: kluczWpisu, rodzaj, tytul, tresc: rodzaj === 'awaria' ? nazwaMaszyny(hala.slowniki, d.maszyna) : (d.tytul || ''),
                                                      adres: rodzaj === 'awaria' ? 'awarie' : rodzaj === 'bhp' ? 'bhp' : 'zlecenia', id, pilne });
        }
      };
      const gra = () => !(o.wlaczony && !o.wlaczony());
      if (typ === 'awaria' && o.awarie !== false && obiekt.status === 'zgloszona' && obiekt.aktywny !== false
          && d.zglosil !== (hala.pracownik && hala.pracownik.id)) {
        const stoi = ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.priorytety) || []).some(p => p.kod === d.priorytet && p.zatrzymuje);
        wpis('awaria', stoi ? 'Awaria — maszyna stoi' : 'Nowa awaria', stoi);
        if (gra()) zagraj('awaria', stoi);
      }
      if (typ === 'zlecenie' && obiekt.status === 'nowe' && d.priorytet === 'pilne' && o.zlecenia) {
        const z = o.zlecenia();
        const ja = hala.pracownik && hala.pracownik.id;
        // D76: zlecenie „do kierownika działu” słyszy tylko kierownik — reszta działu go nie widzi.
        const kierownik = ((hala.pracownik && hala.pracownik.role) || []).some(r => ['kierownik', 'kierownik_ur', 'kierownik_kj', 'kierownik_mag', 'admin'].includes(r));
        const tylkoKierownik = d.do_kierownika === true && !d.wykonawca && !kierownik;
        if (z && !tylkoKierownik && (d.wykonawca === ja || (d.dzial === z.dzial && (!d.wykonawca || d.wykonawca === ja)))) {
          wpis('zlecenie', 'Pilne zadanie', true);
          if (gra()) zagraj('pilne');
        }
      }
      if (typ === 'bhp_zgloszenie' && o.bhp && obiekt.status === 'otwarte' && d.zglosil !== (hala.pracownik && hala.pracownik.id)
          && bhpPilne(hala.kontrakt, d.rodzaj)) {
        wpis('bhp', 'Pilne zgłoszenie BHP', true);
        if (gra()) zagraj('pilne');
      }
    });
    dopisz();
  }

  /* Czy rodzaj zgłoszenia BHP jest pilny (stała rodzaje_bhp z kontraktu, pole „pilne”) — ta sama reguła co push huba. */
  const bhpPilne = (kontrakt, rodzaj) => (((kontrakt && kontrakt.stale && kontrakt.stale.rodzaje_bhp) || [])
    .some(r => r && r.kod === rodzaj && r.pilne));

  /* Dawny baner „Dźwięk wyłączony” (D64) w Liderze, UR i KJ. R-5 (decyzja właściciela 2026-12-07): baneru nie ma — stan dźwięku mówi
     dzwonek w nagłówku (naglowek.js: zwykły dzwonek przed pierwszym dotknięciem, dzwoniący, gdy dźwięk działa). Funkcja zostaje w API
     (aplikacje mogły ją wołać), tylko zdejmuje pasek, gdyby został w stronie. */
  function pasek() {
    const el = global.document && global.document.getElementById('hala-dzwonek');
    if (el) el.remove();
  }

  /* „Sprawdź dźwięki” (Moje konto → Powiadomienia, we wszystkich aplikacjach hali): kolejno cały zestaw — człowiek
     słyszy każdy sygnał i wie, jak brzmi (STYL-GK §6a). */
  function sprawdz() {
    odblokuj();
    // 2026-10-19: cały zestaw po kolei (także „reakcja” kierownika, D77) — każdy rodzaj brzmi inaczej, awaria najwyraźniej.
    [['info', 150], ['sukces', 1150], ['reakcja', 2150], ['blad', 3250], ['pilne', 4250], ['awaria', 6100], ['zatrzymanie', 8800]]
      .forEach(([r, ms]) => setTimeout(() => zagraj(r), ms));
  }

  global.HalaDzwieki = { zagraj, sledz, odblokuj, gotowy, WZORY, bhpPilne, pasek, sprawdz };

  // ================================================================ okno (wspólne)

  /* Adresy blob: podglądów zdjęć w oknie (zdjęcie zgłoszenia, odbioru, przekazania). Zwalniane przy następnym otwarciu okna — wcześniej
     każde wybrane zdjęcie zostawało w pamięci strony do jej zamknięcia (telefon lidera ma ją otwartą całą zmianę). Najwyżej jedno okno
     zdjęć naraz, więc w pamięci zostaje co najwyżej jego komplet. */
  let adresyOkna = [];
  const adresPodgladu = plik => { const u = URL.createObjectURL(plik); adresyOkna.push(u); return u; };
  function zwolnijAdresyOkna() {
    for (const u of adresyOkna) { try { URL.revokeObjectURL(u); } catch (e) { /* stara przeglądarka */ } }
    adresyOkna = [];
  }

  /* Jedno okno na raz: tworzone przy pierwszym użyciu, treść podmieniana. zamknij() — po zapisie albo „Anuluj”. */
  function okno(html, przy) {
    let d = global.document.getElementById('hala-dzialania-okno');
    if (!d) {
      d = global.document.createElement('dialog');
      d.id = 'hala-dzialania-okno';
      d.className = 'hala-okno hala-dzialania';
      global.document.body.appendChild(d);
    }
    if (d.open) d.close();
    zwolnijAdresyOkna();
    d.innerHTML = html;
    const zamknij = () => { if (d.open) d.close(); };
    for (const b of d.querySelectorAll('[data-zamknij]')) b.addEventListener('click', zamknij);
    if (przy) przy(d, zamknij);
    d.showModal();
    return { d, zamknij };
  }

  const nazwaOsoby = (hala, id) => { if (!id) return ''; const p = (hala.pracownicy || []).find(x => x.id === id); return p ? p.nazwa : id; };
  const nazwaMaszyny = (sl, kod) => ((((sl || {}).maszyny || {})[kod] || {}).nazwa || kod || '');

  function czasPoLudzku(t) {
    const ms = Date.parse(t);
    if (isNaN(ms) || !H() || !H().lokalny) return '';
    return H().dataGodzina ? H().dataGodzina(ms) : '';   // §1d (16.12): jeden zapis daty w hali
  }

  /* Pole zdjęcia: przycisk ze wspólnego hala.css (.hala-zdjecie) z miniaturą. wymagane — napis i czerwona ramka. */
  const poleZdjecia = (nazwa, wymagane) => `<div class="hala-zdjecie">
      <label class="hala-zdjecie-przycisk"><input name="${nazwa}" type="file" accept="image/*" capture="environment"
        aria-label="Zdjęcie"><span data-napis>${global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('aparat', 20)}</span>` : ''}${wymagane ? 'Dodaj zdjęcie (wymagane)' : 'Dodaj zdjęcie'}</span></label>
      <img class="hala-zdjecie-miniatura" alt="" hidden><span class="hala-zdjecie-nazwa">${wymagane ? '' : '(opcjonalnie)'}</span></div>`;
  function podlaczZdjecie(f, nazwa) {
    const input = f.querySelector(`input[name="${nazwa}"]`);
    if (!input) return;
    const pole = input.closest('.hala-zdjecie'), img = pole.querySelector('img'), napis = pole.querySelector('[data-napis]');
    input.addEventListener('change', () => {
      const plik = input.files && input.files[0];
      if (img.src) { try { URL.revokeObjectURL(img.src); } catch (e) { /* – */ } }
      img.hidden = !plik;
      if (plik) { img.src = adresPodgladu(plik); napis.innerHTML = (global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('aparat', 20)}</span>` : '') + 'Zmień zdjęcie'; }
    });
  }

  function bladOkna(d, tekst) { const b = d.querySelector('.hala-okno-blad'); if (b) { b.textContent = tekst; b.hidden = !tekst; } }

  // ================================================================ historia (zlecenie i inne obiekty)

  const OPISY_ZDARZEN = {
    'zlecenie.pozycja_wykonana': 'Pozycja odhaczona', 'zlecenie.pozycja_pominieta': 'Pozycja pominięta', 'zlecenie.pozycja_cofnieta': 'Odhaczenie cofnięte',
    'zlecenie.edytowane': 'Poprawione przez kierownika', 'zlecenie.postep': 'Krok wykonania',
    'zlecenie.utworzone': 'Zlecone', 'zlecenie.zaplanowane': 'Zaplanowane', 'zlecenie.plan_zmieniony': 'Plan zaktualizowany',
    'zlecenie.aktywowane': 'Zlecone (z planu)', 'zlecenie.przyjete': 'Przyjęte — „Przyjmuję”', 'zlecenie.wykonane': 'Zrobione',
    'zlecenie.odrzucone': '„Nie mogę”', 'zlecenie.zwrocone': 'Zwrócone przez kierownika', 'zlecenie.zamkniete': 'Odebrane przez kierownika',
    'zlecenie.anulowane': 'Odwołane', 'zlecenie.przepadlo': 'Minął koniec zmiany', 'zlecenie.cofniete': 'Cofnięte przez autora',
    'zgloszenie.utworzone': 'Zgłoszone', 'zgloszenie.przyjete': 'Przyjęte przez kierownika', 'zgloszenie.odrzucone': 'Odrzucone',
    'narzedzia.odlozone': 'Odłożone do odbioru', 'narzedzia.odebrane': 'Odebrane',
    'zlecenie.przekazane': 'Przekazane', 'zlecenie.rozdzielone': 'Rozdzielone',       // D76
    'zlecenie.zatwierdzone_automatycznie': 'Zatwierdzone automatycznie (koniec zmiany)', 'zlecenie.pozycja_odebrana': 'Pozycja odebrana', 'zlecenie.pozycja_zwrocona': 'Pozycja zwrócona do poprawy',   // D87
    'bhp.zgloszenie': 'Zgłoszone', 'bhp.zamkniete': 'Zamknięte przez kierownika',
  };

  /* Zdarzenia obiektu → wiersze historii (czysta funkcja): {kiedy, kto, co, teksty[], zdjecia[], spoznienie}.
     Spóźnienie przy „Zrobione”: wykonane po terminie zlecenia (termin z utworzenia, planu albo aktywacji). */
  /* Właściciel 2026-12-15 („nie widzę, której pozycji dotyczy wpis”): zdarzenia pozycji niosą tylko jej id (`pozycja`). Lista pozycji
     zlecenia — z samych zdarzeń (utworzone / aktywowane / edytowane mają `pozycje`, nazwa z chwili zdarzenia), a gdy historia jej
     nie ma — z obecnego stanu zlecenia (opcja `pozycje`). Numer = miejsce na liście, jak na karcie zadania. Id spoza obu list —
     „pozycja nieznana (stary zapis)”: nie zgadujemy po kolejności ani czasie. */
  const STANY_POZYCJI = {
    'zlecenie.pozycja_wykonana': 'odhaczona', 'zlecenie.pozycja_pominieta': 'pominięta', 'zlecenie.pozycja_cofnieta': 'odhaczenie cofnięte',
    'zlecenie.pozycja_odebrana': 'odebrana', 'zlecenie.pozycja_zwrocona': 'zwrócona do poprawy',
    'checklista.pozycja_wykonana': 'odhaczona', 'checklista.pozycja_pominieta': 'pominięta', 'checklista.pozycja_cofnieta': 'odhaczenie cofnięte',
  };
  function opisPozycji(lista, id) {
    const i = (lista || []).findIndex(p => p && p.id === id);
    if (i < 0) return { id, nr: null, z: (lista || []).length, nazwa: '', wymagane: [], tekst: 'Pozycja nieznana (stary zapis)' };
    const p = lista[i];
    const wymagane = [p.wymagaj_zdjecia === true && 'zdjęcie', p.wymagaj_notatki === true && 'notatka',
                      p.wymagaj_skanu === true && 'skan QR', p.wymagaj_rcp === true && 'RCP'].filter(Boolean);
    const nazwa = String(p.nazwa || '').trim() || '(bez nazwy)';
    return { id, nr: i + 1, z: lista.length, nazwa, wymagane, tekst: `Pozycja ${i + 1} z ${lista.length}: ${nazwa}` };
  }
  /* Stan pozycji odtworzony ze zdarzeń (do podsumowania przy „Zrobione”, odbiorze i zatwierdzeniu automatycznym). */
  function podsumowaniePozycji(lista, st) {
    const ids = (lista || []).filter(p => p && p.id).map(p => p.id);
    if (!ids.length) return '';
    const wyk = ids.filter(i => st.wyk.has(i)).length, pom = ids.filter(i => st.pom.has(i)).length;
    const reszta = ids.length - wyk - pom;
    return `Pozycje: odhaczone ${wyk} z ${ids.length}` + (pom ? `, pominięte ${pom}` : '') + (reszta ? `, niezrobione ${reszta}` : '');
  }

  function wierszeHistorii(zdarzenia, { pracownicy, H: Hh, pozycje: pozycjeStanu } = {}) {
    const nazwa = id => { if (!id) return ''; const p = (pracownicy || []).find(x => x.id === id); return p ? p.nazwa : (id === 'system' ? 'Serwer (automat)' : id); };
    let termin = null;
    const stanu = Array.isArray(pozycjeStanu) ? pozycjeStanu.filter(p => p && p.id) : [];
    let lista = null;                                         // lista pozycji z chwili zdarzenia (z historii)
    const st = { wyk: new Set(), pom: new Set() };
    // Pozycja z listy z historii, a gdy jej tam nie ma (stara historia bez „utworzone” albo pozycja dodana później) — z obecnego stanu.
    const pozycjaZ = id => { const a = lista ? opisPozycji(lista, id) : null; return a && a.nr ? a : opisPozycji(stanu, id); };
    return (zdarzenia || []).map(z => {
      const d = z.dane || {};
      if (d.termin) termin = Date.parse(d.termin);
      if (Array.isArray(d.pozycje) && d.pozycje.some(p => p && p.id)) lista = d.pozycje.filter(p => p && p.id);
      const listaTeraz = lista || stanu;
      // Pozycja, której dotyczy wpis (zdarzenia pozycji i krok wykonania przypisany do pozycji).
      const pozycja = typeof d.pozycja === 'string' && d.pozycja ? Object.assign(pozycjaZ(d.pozycja), { stan: STANY_POZYCJI[z.typ] || null }) : null;
      if (pozycja) {
        if (/pozycja_wykonana$/.test(z.typ)) { st.wyk.add(d.pozycja); st.pom.delete(d.pozycja); }
        else if (/pozycja_pominieta$/.test(z.typ)) { st.pom.add(d.pozycja); st.wyk.delete(d.pozycja); }
        else if (/pozycja_(cofnieta|zwrocona)$/.test(z.typ)) { st.wyk.delete(d.pozycja); st.pom.delete(d.pozycja); }
      }
      const teksty = [];
      for (const [pole, etykieta] of [['tytul', ''], ['opis', ''], ['uwagi', 'Notatka: '], ['powod', 'Powód: '], ['co', ''], ['miejsce', 'Miejsce: '], ['dzialania', 'Działania: ']]) {
        if (typeof d[pole] === 'string' && d[pole].trim() && !(pole === 'tytul' && z.typ !== 'zgloszenie.utworzone')) teksty.push(etykieta + d[pole].trim());
      }
      if (d.skan) teksty.push(`Zeskanowano QR maszyny ${d.skan}`);
      if (typeof d.numer_wz === 'string' && d.numer_wz.trim()) teksty.push(`Numer WZ: ${d.numer_wz.trim()}`);      // 1.48.0
      // D87: uwaga przy zwrocie pozycji to powód zwrotu, nie zwykła notatka.
      if (z.typ === 'zlecenie.pozycja_zwrocona') { const i = teksty.findIndex(t => t.startsWith('Notatka: ')); if (i >= 0) teksty[i] = 'Powód: ' + teksty[i].slice(9); }
      // D76: komu kierownik działu przekazał albo rozdzielił zlecenie.
      if (z.typ === 'zlecenie.przekazane' && d.wykonawca) teksty.unshift(`Dla: ${nazwa(d.wykonawca)}`);
      if (z.typ === 'zlecenie.rozdzielone' && Array.isArray(d.wykonawcy)) teksty.unshift(`Dla: ${d.wykonawcy.map(nazwa).join(', ')}`);
      if (pozycja && pozycja.wymagane.length && /pozycja_(wykonana|pominieta)$/.test(z.typ)) teksty.unshift(`Wymagane: ${pozycja.wymagane.join(', ')}`);
      // Oddanie, odbiór i zatwierdzenie zadania cyklicznego: ile pozycji zrobiono — i których nie (1.33.0: „Zamknij z tym, co jest”).
      if (/^zlecenie\.(wykonane|zamkniete|zatwierdzone_automatycznie)$/.test(z.typ)) {
        const p = podsumowaniePozycji(listaTeraz, st);
        if (p) teksty.unshift(p);
        if (Array.isArray(d.niewykonane) && d.niewykonane.length)
          teksty.push('Niewykonane: ' + d.niewykonane.map(i => { const o = pozycjaZ(i); return o.nr ? `${o.nr}. ${o.nazwa}` : o.tekst; }).join('; '));
        if (z.typ === 'zlecenie.zatwierdzone_automatycznie' && d.przyczyna === 'wdrozenie') teksty.push('Przyczyna: starsze zadanie zatwierdzone przy wdrożeniu odbioru zmianowego');
        if (z.typ === 'zlecenie.zatwierdzone_automatycznie' && d.przyczyna === 'wz_magazynu') teksty.push('Przyczyna: WZ od magazynu — zadanie bez odbioru, zamyka się samo');
      }
      if (z.typ === 'zlecenie.zwrocone') { st.wyk.clear(); st.pom.clear(); }
      let spoznienie = null;
      const czas = Date.parse(z.czas);
      if (z.typ === 'zlecenie.wykonane' && termin && !isNaN(czas) && czas > termin && Hh && Hh.formatCzasu) spoznienie = `spóźnione o ${Hh.formatCzasu(czas - termin)}`;
      const co = z.typ === 'zlecenie.zatwierdzone_automatycznie' && d.przyczyna === 'wz_magazynu' ? 'Zamknięte automatycznie (bez odbioru)'
        : OPISY_ZDARZEN[z.typ] || z.typ.split('.').pop().replace(/_/g, ' ');
      return { kiedy: z.czas, kto: nazwa(z.autor), co,
               teksty, zdjecia: [].concat(d.zdjecia || []), spoznienie, uwaga: z.uwaga || null, pozycja,
               // 1.52.0: pliki WZ inne niż zdjęcie (PDF, skan) — [{id, nazwa}]
               pliki: [].concat(d.zalaczniki || []).filter(x => x && typeof x.id === 'string').map(x => ({ id: x.id, nazwa: String(x.nazwa || 'Plik') })) };
    });
  }

  async function historia(hala, typ, id, opcje) {
    const o = opcje || {};
    const obiekt = hala.obiekt(typ, id) || {};
    const tytul = o.tytul || (obiekt.dane || {}).tytul || (obiekt.dane || {}).co || 'Historia';
    const { d } = okno(`<form method="dialog"><h2>${esc(tytul)}</h2>
      <p class="hala-okno-opis">${esc(obiekt.numer || '')}${obiekt.etykieta ? ` · ${esc(obiekt.etykieta)}` : ''}</p>
      ${/* R-4 (2026-12-07): pasek kroków zlecenia zszedł z listy — jest tutaj i po „Więcej” na karcie. */
        typ === 'zlecenie' && global.HalaZlecenia && global.HalaZlecenia.krokiStatusu ? global.HalaZlecenia.krokiStatusu(obiekt.status, !!(obiekt.dane || {}).przyjal) : ''}
      <div class="hala-historia" data-lista><p class="hala-okno-opis">Wczytuję historię…</p></div>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Zamknij</button></div></form>`);
    const lista = d.querySelector('[data-lista]');
    try {
      const wiersze = wierszeHistorii(await hala.historia(typ, id), { pracownicy: hala.pracownicy, H: H(), pozycje: (obiekt.dane || {}).pozycje });
      lista.innerHTML = wiersze.map(w => `<div class="hala-historia-wiersz">
          <div class="hala-historia-gora"><b>${esc(w.co)}</b><span>${esc(czasPoLudzku(w.kiedy))}</span></div>
          ${w.pozycja ? `<p class="hala-historia-tekst hala-historia-pozycja">${ikona('lista', 16)}${w.pozycja.nr ? `<b>Pozycja ${w.pozycja.nr} z ${w.pozycja.z}:</b> ${esc(w.pozycja.nazwa)}` : `<b>${esc(w.pozycja.tekst)}</b>`}</p>` : ''}
          <div class="hala-okno-opis">${esc(w.kto)}${w.spoznienie ? ` · <span class="hala-historia-spoznione">${esc(w.spoznienie)}</span>` : ''}</div>
          ${w.teksty.map(t => `<p class="hala-historia-tekst">${esc(t)}</p>`).join('')}
          ${w.zdjecia.length ? `<div class="hala-zlecenie-zdjecia">${w.zdjecia.map((z, i) => { const podpis = `Zdjęcie ${i + 1}${w.pozycja ? ` — ${w.pozycja.nr ? `pozycja ${w.pozycja.nr}: ${w.pozycja.nazwa}` : w.pozycja.tekst}` : ''}`;
            return `<a data-plik="${esc(z)}" target="_blank" rel="noopener" title="${esc(podpis)}"><img class="hala-zlecenie-foto" data-plik="${esc(z)}" alt="${esc(podpis)}" loading="lazy"></a>`; }).join('')}</div>` : ''}
          ${(w.pliki || []).length ? `<div class="hala-zlecenie-zdjecia">${w.pliki.map(z => `<a class="hala-zlecenie-plik" data-plik-nazwa="${esc(z.nazwa)}" data-plik="${esc(z.id)}" target="_blank" rel="noopener" title="Otwórz plik: ${esc(z.nazwa)}">${ikona('dokument', 18)}<span>${esc(z.nazwa)}</span></a>`).join('')}</div>` : ''}
        </div>`).join('') || '<p class="hala-okno-opis">Brak zdarzeń.</p>';
      for (const el of lista.querySelectorAll('[data-plik]')) hala.adresPliku(el.dataset.plik).then(u => {
        if (el.tagName === 'IMG') { el.src = u; return; }
        // 1.52.0: plik WZ — blob z telefonu pobiera się pod nazwą, z huba nazwa jedzie w ?nazwa= (Content-Disposition)
        if (el.dataset.plikNazwa && /^blob:/.test(u)) el.setAttribute('download', el.dataset.plikNazwa);
        el.href = el.dataset.plikNazwa && !/^blob:/.test(u) ? u + (u.includes('?') ? '&' : '?') + 'nazwa=' + encodeURIComponent(el.dataset.plikNazwa) : u;
      }).catch(() => {});
    } catch (e) {
      lista.innerHTML = `<p class="hala-okno-blad">${esc(bezSieci(e) ? 'Historia wymaga połączenia z serwerem.' : (e && e.message) || 'Nie udało się wczytać historii.')}</p>`;
    }
  }

  // ================================================================ zgłoszenie nieprawidłowości

  /* Dział zgłoszenia = dział osoby (pierwsza rola z kontraktu stale.dzialy). */
  function dzialOsoby(hala) {
    const role = (hala.pracownik && hala.pracownik.role) || [];
    const d = ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.dzialy) || []).find(x => (x.role || []).some(r => role.includes(r)));
    return d ? d.kod : null;
  }

  function opcjeMaszyn(sl, wybrana) {
    return '<option value="">— żadna —</option>' + Object.entries((sl && sl.maszyny) || {})
      .sort(([, a], [, b]) => String((a || {}).nazwa || '').localeCompare(String((b || {}).nazwa || ''), 'pl', { numeric: true }))
      .map(([k, m]) => `<option value="${esc(k)}" ${k === wybrana ? 'selected' : ''}>${esc((m && m.nazwa) || k)} (${esc(k)})</option>`).join('');
  }

  function zglos(hala, opcje) {
    const o = opcje || {};
    okno(`<form method="dialog"><h2>Zgłoś nieprawidłowość</h2>
      <p class="hala-okno-opis">Trafi do Kierownika zakładu — przyjmie je (i zrobi zadanie) albo odrzuci z powodem.</p>
      <label>Co jest nie tak?<input name="tytul" required maxlength="200" placeholder="np. Cieknie olej spod osłony"></label>
      <label>Maszyna (opcjonalnie)<select name="maszyna">${opcjeMaszyn(hala.slowniki, o.maszyna)}</select></label>
      <label>Szczegóły (opcjonalnie)<textarea name="opis" rows="3" maxlength="4000"></textarea></label>
      ${poleZdjecia('zdjecie', false)}
      <label class="hala-zlecenie-pilne"><input type="checkbox" name="pilne">
        <span><b>${ikona('ostrzezenie', 16)} Pilne — powiadom kierownika</b><span class="slaby">Kierownik zakładu i Menedżer dostaną pilne powiadomienie z dźwiękiem.</span></span></label>
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">${ikona('haczyk', 16)}Wyślij do kierownika</button></div></form>`,
    (d, zamknij) => {
      const f = d.querySelector('form');
      podlaczZdjecie(f, 'zdjecie');
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        b.disabled = true;
        try {
          const dane = { tytul: f.tytul.value.trim() };
          if (!dane.tytul) throw new Error('Napisz, co jest nie tak.');
          const dzial = o.dzial || dzialOsoby(hala);
          if (dzial) dane.dzial = dzial;
          if (f.opis.value.trim()) dane.opis = f.opis.value.trim();
          if (f.maszyna.value) {
            dane.maszyna = f.maszyna.value;
            const l = ((hala.slowniki.maszyny || {})[dane.maszyna] || {}).linia;
            if (l) dane.linia = l;
          }
          if (f.zdjecie.files[0]) dane.zdjecia = [await hala.dodajPlik(f.zdjecie.files[0])];
          // 1.44.0: pole tylko wtedy, gdy zaznaczone (i gdy serwer je zna) — starszy serwer odrzuciłby nieznane pole.
          const znaPilne = !!(((hala.kontrakt || {}).zdarzenia || {})['zgloszenie.utworzone'] || {}).pola
            && !!hala.kontrakt.zdarzenia['zgloszenie.utworzone'].pola.pilne;
          if (f.pilne.checked && znaPilne) dane.pilne = true;
          await hala.zapisz('zgloszenie.utworzone', hala.nowyId(), dane);
          zamknij();
          if (o.gotowe) o.gotowe('Zgłoszone — kierownik dostał powiadomienie');
        } catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się wysłać.'); b.disabled = false; }
      });
    });
  }

  // ================================================================ D76: kierownik działu przekazuje i rozdziela
  // Właściciel 2026-10-19: „Kierownicy innych działów rozdzielają je [zadania od kierownika zakładu] między siebie i swoich
  // podwładnych.” Te same okna w GK Utrzymanie Ruchu, GK Kontrola Jakości (ekran Zleceń) i w Panelu (lider UR i kierownik KJ).

  /* Osoby działu zlecenia (aktywne, z rolą działu): kierownicy działu na górze — „między siebie” — potem reszta, alfabetycznie. */
  function osobyDzialu(hala, kodDzialu) {
    const dz = ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.dzialy) || []).find(x => x && x.kod === kodDzialu) || {};
    const l = H() && H().lokalny ? H().lokalny(hala.teraz()) : null, dd = n => String(n).padStart(2, '0');
    const dzien = l ? `${l.rok}-${dd(l.miesiac)}-${dd(l.dzien)}` : null;
    // Audyt końcowy 18.12: dopisek z nazwą funkcji z kontraktu („Lider Utrzymania Ruchu”, „Kierownik Kontroli Jakości”), nie „kierownik”.
    const funkcja = dz.rola_kierownika && H() && H().nazwaRoliMenu ? H().nazwaRoliMenu({ role: [dz.rola_kierownika] }, hala.kontrakt) : '';
    return (hala.pracownicy || []).filter(p => p && p.aktywny !== false && (p.role || []).some(r => (dz.role || []).includes(r)))
      .map(p => ({ id: p.id, nazwa: p.nazwa || p.id, kierownik: !!dz.rola_kierownika && (p.role || []).includes(dz.rola_kierownika), funkcja,
                   urlop: !!(dzien && H().naUrlopie && H().naUrlopie(hala.slowniki, p.id, dzien)) }))
      .sort((a, b) => (b.kierownik - a.kierownik) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
  }
  const cssEsc = v => (global.CSS && global.CSS.escape ? global.CSS.escape(v) : String(v));
  const dopiskiOsoby = o => [o.kierownik ? (o.funkcja || 'lider działu') : '', o.urlop ? 'urlop' : ''].filter(Boolean).join(', ');

  /* D91 (właściciel 2026-11-19: „daj możliwość dołączania zdjęć do zlecanych zadań”): przy przekazaniu można dołożyć
     zdjęcia. Pole zdjecia w zlecenie.przekazane = PEŁNA lista (istniejące + nowe) — hub zastępuje listę i odrzuca taką, która
     gubi istniejące albo przekracza MAKS_ZDJEC_ZLECENIA (9). Bez nowych zdjęć — undefined (pola nie wysyłamy, zdjęcia zostają bez zmian). */
  const MAKS_ZDJEC_ZLECENIA = 9;                      // właściciel 2026-11-24: „Limit to 9 zdjęć” (hub: MAKS_ZDJEC_ZLECENIA)
  function zdjeciaPrzekazania(stare, noweIds) {
    const s = [].concat(stare || []).filter(x => typeof x === 'string');
    const n = [].concat(noweIds || []).filter(x => typeof x === 'string' && x && !s.includes(x));
    return n.length ? s.concat(n) : undefined;
  }

  /* Kilka zdjęć w jednym polu (aparat albo galeria — bez capture, właściciel 2026-11-19): miniatury z ✕, najwyżej maks.
     Zwraca () => wybrane pliki. Wygląd z hala.css (.hala-zlecenie-miniatury — jak przy „Zrobione”). */
  function podlaczWieleZdjec(kontener, maks) {
    const pliki = [];
    const rysuj = () => {
      for (const p of pliki) if (!p.url) p.url = adresPodgladu(p.plik);
      kontener.innerHTML = pliki.map((p, i) => `<span class="hala-zlecenie-miniatura"><img src="${esc(p.url)}" alt="Zdjęcie ${i + 1}">
          <button type="button" data-usun="${i}" aria-label="Usuń zdjęcie ${i + 1}">${global.GKIkony ? global.GKIkony.html('zamknij', 16) : '×'}</button></span>`).join('')
        + (pliki.length < maks ? `<label class="hala-zlecenie-zdjecie">${global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('aparat', 20)}</span>` : ''}${pliki.length ? 'Jeszcze jedno' : 'Dołącz zdjęcie (opcjonalnie)'}
          <input type="file" accept="image/*" multiple data-zdjecia-przekazania hidden></label>` : '');
    };
    kontener.addEventListener('change', ev => {
      if (!ev.target.matches('[data-zdjecia-przekazania]')) return;
      for (const plik of Array.from(ev.target.files || [])) if (pliki.length < maks) pliki.push({ plik });
      rysuj();
    });
    kontener.addEventListener('click', ev => {
      const b = ev.target.closest('[data-usun]');
      if (!b) return;
      const [p] = pliki.splice(+b.dataset.usun, 1);
      if (p && p.url) { try { URL.revokeObjectURL(p.url); } catch (e) { /* – */ } }
      rysuj();
    });
    rysuj();
    return () => pliki.map(p => p.plik);
  }

  function przekaz(hala, id, opcje) {
    const o = opcje || {};
    const z = hala.obiekt('zlecenie', id);
    if (!z) return;
    const d = z.dane || {};
    const osoby = osobyDzialu(hala, d.dzial).filter(x => x.id !== d.wykonawca);
    const stareZdjecia = [].concat(d.zdjecia || []).filter(x => typeof x === 'string');
    const wolneZdjecia = Math.max(0, MAKS_ZDJEC_ZLECENIA - stareZdjecia.length);
    okno(`<form method="dialog"><h2>Przekaż zadanie</h2>
      <p class="hala-okno-opis">${esc(d.tytul || '')}${d.wykonawca ? ` · teraz: ${esc(nazwaOsoby(hala, d.wykonawca))}` : ''}</p>
      <fieldset><legend>Komu</legend>${osoby.map(x => `<label class="hala-zespol-zaznacz"><input type="radio" name="osoba" value="${esc(x.id)}" required>
        ${esc(x.nazwa)}${dopiskiOsoby(x) ? ` <span class="slaby">(${esc(dopiskiOsoby(x))})</span>` : ''}</label>`).join('') || '<p class="hala-okno-opis">Nikt inny w dziale nie ma konta.</p>'}</fieldset>
      <label>Uwagi (opcjonalnie)<textarea name="uwagi" rows="2" maxlength="2000"></textarea></label>
      <div class="hala-zlecenie-pole"><span class="hala-zlecenie-etykieta">Zdjęcia${stareZdjecia.length ? ` <span class="slaby">— już ${stareZdjecia.length} przy zadaniu</span>` : ''}</span>
        ${wolneZdjecia ? '<div class="hala-zlecenie-miniatury" data-zdjecia></div>' : `<p class="hala-okno-opis">Zadanie ma już ${MAKS_ZDJEC_ZLECENIA} zdjęć.</p>`}</div>
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">Przekaż</button></div></form>`,
    (dlg, zamknij) => {
      const f = dlg.querySelector('form');
      const kontener = f.querySelector('[data-zdjecia]');
      const wybranePliki = kontener ? podlaczWieleZdjec(kontener, wolneZdjecia) : () => [];
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        const osoba = (f.querySelector('input[name="osoba"]:checked') || {}).value;
        if (!osoba) { bladOkna(dlg, 'Wybierz osobę.'); return; }
        b.disabled = true;
        try {
          const dane = { wykonawca: osoba };
          if (f.uwagi.value.trim()) dane.uwagi = f.uwagi.value.trim();
          // D91: pliki idą zwykłą kolejką zdjęć (hala.dodajPlik), lista — w zdarzeniu przekazania.
          const noweIds = [];
          for (const plik of wybranePliki()) noweIds.push(await hala.dodajPlik(plik));
          const zdjecia = zdjeciaPrzekazania(stareZdjecia, noweIds);
          if (zdjecia) dane.zdjecia = zdjecia;
          await hala.zapisz('zlecenie.przekazane', id, dane);
          zamknij();
          if (o.gotowe) o.gotowe(`Przekazane: ${nazwaOsoby(hala, osoba)} dostał(a) powiadomienie`);
        } catch (e) { bladOkna(dlg, (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  function rozdziel(hala, id, opcje) {
    const o = opcje || {};
    const z = hala.obiekt('zlecenie', id);
    if (!z) return;
    const d = z.dane || {};
    const juz = new Set(((H() && H().postepRozdzialu && H().postepRozdzialu(z, hala.obiekty('zlecenie'))) || { czesci: [] }).czesci.map(c => c.wykonawca));
    const osoby = osobyDzialu(hala, d.dzial);
    okno(`<form method="dialog"><h2>Rozdziel zadanie</h2>
      <p class="hala-okno-opis">${esc(d.tytul || '')} — każda zaznaczona osoba dostaje swoją część. Całość będzie zrobiona, gdy zrobią wszyscy.</p>
      <fieldset><legend>Komu</legend>${osoby.map(x => `<label class="hala-zespol-zaznacz"><input type="checkbox" name="osoby" value="${esc(x.id)}" ${juz.has(x.id) ? 'disabled' : ''}>
        ${esc(x.nazwa)}${dopiskiOsoby(x) || juz.has(x.id) ? ` <span class="slaby">(${esc([dopiskiOsoby(x), juz.has(x.id) ? 'już ma część' : ''].filter(Boolean).join(', '))})</span>` : ''}</label>
        <input name="czesc-${esc(x.id)}" maxlength="500" placeholder="Jego część (opcjonalnie), np. hala A" aria-label="Część: ${esc(x.nazwa)}" hidden>`).join('')
        || '<p class="hala-okno-opis">Nikt w dziale nie ma konta.</p>'}</fieldset>
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">Rozdziel</button></div></form>`,
    (dlg, zamknij) => {
      const f = dlg.querySelector('form');
      // Pole „część” pokazuje się przy zaznaczonej osobie — bez tego okno dla 10 osób to 10 pustych pól.
      f.addEventListener('change', ev => {
        if (ev.target.name !== 'osoby') return;
        const pole = f.querySelector(`input[name="czesc-${cssEsc(ev.target.value)}"]`);
        if (pole) { pole.hidden = !ev.target.checked; if (ev.target.checked) pole.focus(); }
      });
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        const wybrani = [...f.querySelectorAll('input[name="osoby"]:checked')].map(x => x.value);
        if (!wybrani.length) { bladOkna(dlg, 'Zaznacz osoby.'); return; }
        if (wybrani.length === 1 && !juz.size) { bladOkna(dlg, 'Jedna osoba — użyj „Przekaż”.'); return; }
        const czesci = {};
        for (const os of wybrani) { const p = f.querySelector(`input[name="czesc-${cssEsc(os)}"]`); if (p) czesci[os] = p.value; }
        b.disabled = true;
        try {
          const r = global.HalaZlecenia.daneRozdzialu(z, wybrani, czesci, () => hala.nowyId());
          // Najpierw części, potem „rozdzielone” — hub sprawdza, że każda część już jest (kolejka wysyła po kolei).
          for (const c of r.czesci) await hala.zapisz('zlecenie.utworzone', c.id, c.dane);
          await hala.zapisz('zlecenie.rozdzielone', id, r.rozdzielone);
          zamknij();
          if (o.gotowe) o.gotowe(`Rozdzielone na ${r.czesci.length} ${r.czesci.length < 5 ? 'osoby' : 'osób'} — każda dostała powiadomienie`);
        } catch (e) { bladOkna(dlg, (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  // ================================================================ narzędzia do odbioru (mistrz → kierownik)

  const KLUCZ_MIEJSCA = 'hala.narzedzia.miejsce';
  const czytajMiejsce = () => { try { return global.localStorage.getItem(KLUCZ_MIEJSCA) || ''; } catch (e) { return ''; } };

  function odlozNarzedzia(hala, opcje) {
    const o = opcje || {};
    okno(`<form method="dialog"><h2>${global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('narzedzia', 20)}</span>` : ''}Odłóż zużyte narzędzia</h2>
      <p class="hala-okno-opis">Zrób zdjęcie narzędzi w miejscu odbioru. Kierownik zakładu dostanie powiadomienie i potwierdzi odbiór zdjęciem.</p>
      <label>Co odkładasz?<input name="co" required maxlength="200" placeholder="np. 3 frezy Ø12, piła tarczowa"></label>
      <label>Gdzie (miejsce odbioru)<input name="miejsce" maxlength="200" value="${esc(czytajMiejsce())}" placeholder="np. regał przy biurze mistrza"></label>
      <label>Uwagi (opcjonalnie)<textarea name="uwagi" rows="2" maxlength="2000"></textarea></label>
      ${poleZdjecia('zdjecie', true)}
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">Odłożone</button></div></form>`,
    (d, zamknij) => {
      const f = d.querySelector('form');
      podlaczZdjecie(f, 'zdjecie');
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        try {
          if (!f.co.value.trim()) throw new Error('Napisz, co odkładasz.');
          if (!f.zdjecie.files[0]) throw new Error('Zrób zdjęcie odłożonych narzędzi — bez niego kierownik nie potwierdzi odbioru.');
          b.disabled = true;
          const dane = { co: f.co.value.trim(), zdjecia: [await hala.dodajPlik(f.zdjecie.files[0])] };
          if (f.miejsce.value.trim()) { dane.miejsce = f.miejsce.value.trim(); try { global.localStorage.setItem(KLUCZ_MIEJSCA, dane.miejsce); } catch (e) { /* – */ } }
          if (f.uwagi.value.trim()) dane.uwagi = f.uwagi.value.trim();
          await hala.zapisz('narzedzia.odlozone', hala.nowyId(), dane);
          zamknij();
          if (o.gotowe) o.gotowe('Zapisane — kierownik odbierze narzędzia');
        } catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  /* Kierownik zakładu: odbiór narzędzi — zdjęcie obowiązkowe (Panel). */
  function odbierzNarzedzia(hala, id, opcje) {
    const o = opcje || {};
    const n = hala.obiekt('narzedzia', id) || {};
    okno(`<form method="dialog"><h2>Odbiór narzędzi</h2>
      <p class="hala-okno-opis">${esc((n.dane || {}).co || '')}${(n.dane || {}).miejsce ? ` · ${esc(n.dane.miejsce)}` : ''}</p>
      ${poleZdjecia('zdjecie', true)}
      <label>Uwagi (opcjonalnie)<textarea name="uwagi" rows="2" maxlength="2000"></textarea></label>
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">Odbierz</button></div></form>`,
    (d, zamknij) => {
      const f = d.querySelector('form');
      podlaczZdjecie(f, 'zdjecie');
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        try {
          if (!f.zdjecie.files[0]) throw new Error('Zrób zdjęcie odebranych narzędzi.');
          b.disabled = true;
          const dane = { zdjecia: [await hala.dodajPlik(f.zdjecie.files[0])] };
          if (f.uwagi.value.trim()) dane.uwagi = f.uwagi.value.trim();
          await hala.zapisz('narzedzia.odebrane', id, dane);
          zamknij();
          if (o.gotowe) o.gotowe('Odbiór potwierdzony');
        } catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  // ================================================================ awaria ze skanu (UR, KJ — Lider ma swój formularz)

  function zglosAwarie(hala, maszyna, opcje) {
    const o = opcje || {};
    const sl = hala.slowniki || {};
    const prio = ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.priorytety) || []).slice().sort((a, b) => (a.kolejnosc || 9) - (b.kolejnosc || 9));
    // Etap 6b: maszyna ma już otwartą awarię → podpowiedź „Dodać do niej?”. Tylko podpowiedź: bez danych o awariach (offline,
    // świeży telefon) jej nie ma, a „Zgłoś osobną” / „Zgłoś mimo to” zawsze przechodzi. Kontroler i kierownik KJ nie mogą
    // dopisywać notatek do awarii (kontrakt) — dostają samą informację.
    const otwarta = H().otwartaAwariaMaszyny(hala.obiekty('awaria') || [], maszyna);
    const mozeDopisac = H().mozeDopisacDoAwarii(hala.pracownik, hala.kontrakt);
    const etykietaWyslij = otwarta ? (mozeDopisac ? 'Zgłoś osobną' : 'Zgłoś mimo to') : 'Zgłoś do Utrzymania Ruchu';
    okno(`<form method="dialog"><h2>Zgłoś awarię</h2>
      <p class="hala-okno-opis">${esc(nazwaMaszyny(sl, maszyna))} (${esc(maszyna)}) — trafi do Utrzymania Ruchu.</p>
      ${otwarta ? `<div class="hala-duplikat" role="note"><p>${esc(H().podpowiedzODuplikacie(otwarta, { slowniki: sl, pracownicy: hala.pracownicy, mozeDopisac }))}</p>
        ${mozeDopisac ? '<button type="button" class="glowny" data-dopisz>Dodaj do tej awarii</button>' : ''}</div>` : ''}
      <fieldset><legend>Jak bardzo?</legend>${prio.map((p, i) => `<label class="hala-zespol-zaznacz"><input type="radio" name="priorytet" value="${esc(p.kod)}" ${i === 0 ? 'checked' : ''}> ${esc(p.zatrzymuje && Object.keys(sl.linie || {}).length <= 1 ? 'Maszyna stoi' : p.nazwa)}</label>`).join('')}</fieldset>
      <label>Co się dzieje? (opcjonalnie)<textarea name="opis" rows="2" maxlength="2000"></textarea></label>
      ${poleZdjecia('zdjecie', false)}
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" class="glowny">${esc(etykietaWyslij)}</button></div></form>`,
    (d, zamknij) => {
      const f = d.querySelector('form');
      podlaczZdjecie(f, 'zdjecie');
      const dopisz = f.querySelector('[data-dopisz]');
      if (dopisz) dopisz.addEventListener('click', async () => {
        if (dopisz.disabled) return;
        dopisz.disabled = true;
        try {
          // Notatka i zdjęcie trafiają do otwartej awarii (awaria.komentarz) — bez drugiego licznika przestoju.
          const dane = { tekst: f.opis.value.trim() || 'Ponowne zgłoszenie — maszyna dalej nie działa.' };
          if (f.zdjecie.files[0]) dane.zdjecia = [await hala.dodajPlik(f.zdjecie.files[0])];
          await hala.zapisz('awaria.komentarz', otwarta.id, dane);
          zamknij();
          if (o.gotowe) o.gotowe(`Dodane do otwartej awarii${otwarta.numer ? ' ' + otwarta.numer : ''}`);
        } catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); dopisz.disabled = false; }
      });
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        if (b.disabled) return;
        b.disabled = true;
        try {
          const m = (sl.maszyny || {})[maszyna] || {};
          const linia = m.linia || Object.keys(sl.linie || {})[0];
          if (!linia) throw new Error('Maszyna nie ma linii — popraw ją w Ustawieniach (Ustawienia → Maszyny i urządzenia).');
          const dane = { linia, maszyna, priorytet: (f.querySelector('input[name="priorytet"]:checked') || {}).value || 'drobna' };
          if (m.stanowisko) dane.stanowisko = m.stanowisko;
          if (f.opis.value.trim()) dane.opis = f.opis.value.trim();
          if (f.zdjecie.files[0]) dane.zdjecia = [await hala.dodajPlik(f.zdjecie.files[0])];
          await hala.zapisz('awaria.zgloszona', hala.nowyId(), dane);
          zamknij();
          if (o.gotowe) o.gotowe('Awaria zgłoszona — Utrzymanie Ruchu dostało powiadomienie');
        } catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się zgłosić. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  // ================================================================ Etap 6c: „Cofnij” zamiast „Czy na pewno?”

  /* Czynności odwracalne na zleceniu (Przyjmuję, Zrobione, Odbierz, Odwołaj) wykonują się od razu, a pod ręką jest pasek
     „Zrobione. Cofnij” na ok. 8 s. Cofnięcie najpierw próbuje wycofać zapis z kolejki telefonu (jeszcze nie wyszedł — bez
     śladu na serwerze, hala.wycofajZKolejki); gdy już poszedł, wysyła zlecenie.cofniete (hub sprawdza: ta sama osoba, nic się
     nie zmieniło, okno czasu — stale.cofniecia). Czynności nieodwracalne (usuń, wyczyść, reset hasła, odrzucenie) zostają z pytaniem.
     Starszy serwer bez zlecenie.cofniete: paska po prostu nie ma (Hala.mozeCofnac). */
  const CZAS_COFNIECIA_MS = 8000;
  const TEKSTY_CZYNNOSCI = { 'zlecenie.przyjete': 'Przyjęte.', 'zlecenie.wykonane': 'Zrobione.', 'zlecenie.zamkniete': 'Odebrane.', 'zlecenie.anulowane': 'Odwołane.' };
  let pasekCofnij = null;
  function zdejmijCofnij() {
    if (!pasekCofnij) return;
    clearTimeout(pasekCofnij.zegar);
    pasekCofnij.zdejmij();
    pasekCofnij.el.remove();
    pasekCofnij = null;
  }
  function nowyPasekCofnij(doc, tekst) {
    const el = doc.createElement('div');
    el.className = 'hala-cofnij';
    el.setAttribute('role', 'status');
    el.setAttribute('popover', 'manual');   // jak .komunikaty: nad otwartymi oknami <dialog>
    el.innerHTML = `<div class="hala-cofnij-karta"><span class="tekst">${esc(tekst)}</span><button type="button">Cofnij</button></div>`;
    doc.body.appendChild(el);
    try { el.showPopover(); } catch (e) { /* bez popovera zostaje zwykły fixed */ }
    return el;
  }
  /* przed — zlecenie sprzed czynności (hala.obiekt), zd — zdarzenie zwrócone przez hala.zapisz. opcje.komunikat(tekst, rodzaj) — błąd
     cofnięcia. Zwraca true, gdy pasek pokazano. */
  function zaproponujCofniecie(hala, zd, przed, opcje) {
    const o = opcje || {};
    const doc = global.document;
    zdejmijCofnij();                        // nowa czynność zastępuje pasek poprzedniej — cofnąć można tylko ostatnią
    if (!doc || !zd || !H().mozeCofnac(hala.kontrakt, hala.pracownik, zd.typ, przed)) return false;
    const obiekt = zd.obiekt, statusPo = (hala.obiekt('zlecenie', obiekt) || {}).status;
    const el = nowyPasekCofnij(doc, o.tekst || TEKSTY_CZYNNOSCI[zd.typ] || 'Zrobione.');
    // Ktoś zmienił zlecenie po tej czynności — cofnąć jej już nie wolno, pasek znika. Status sprzed czynności jest dozwolony: gdy zapis
    // wychodzi z kolejki, widok telefonu na chwilę wraca do stanu serwera (jeszcze bez tej czynności), zanim dojdzie nowy stan.
    const zdejmij = hala.na('zmiana', ({ typ, id, obiekt: ob }) => {
      if (typ === 'zlecenie' && id === obiekt && ob && ob.status !== statusPo && ob.status !== przed.status) zdejmijCofnij();
    });
    const zegar = setTimeout(zdejmijCofnij, CZAS_COFNIECIA_MS);
    const moj = pasekCofnij = { el, zegar, zdejmij };
    el.querySelector('button').addEventListener('click', async () => {
      if (pasekCofnij !== moj) return;
      zdejmijCofnij();
      try {
        // Wycofanie z kolejki = „jakby nie było”; inaczej cofa hub (zdarzenie w historii zlecenia).
        if (!(await hala.wycofajZKolejki(zd.id)))
          await hala.zapisz('zlecenie.cofniete', obiekt, { cofa: zd.typ, zdarzenie: zd.id, do: przed.status });
        if (o.cofnieto) o.cofnieto('Cofnięte.');
      } catch (e) { if (o.komunikat) o.komunikat((e && e.message) || 'Nie udało się cofnąć. Zrób to jeszcze raz ręcznie.', 'blad'); }
    });
    return true;
  }
  /* C4 (decyzja właściciela 11.12): jeden pasek „Odebrane: N. Cofnij” po „Odbierz wszystkie bez uwag” w Panelu. wpisy = [{ zd, przed }].
     Cofnięcie idzie zlecenie po zleceniu tą samą drogą co pojedyncze (wycofanie z kolejki albo zlecenie.cofniete — hub pilnuje okna
     czasu i tego, czy nikt nic nie zmienił); czego nie da się cofnąć, zostaje odebrane i komunikat mówi, ile. */
  function zaproponujCofniecieWielu(hala, wpisy, opcje) {
    const o = opcje || {};
    const doc = global.document;
    zdejmijCofnij();
    const doCofniecia = (wpisy || []).filter(w => w && w.zd && w.przed && H().mozeCofnac(hala.kontrakt, hala.pracownik, w.zd.typ, w.przed));
    if (!doc || !doCofniecia.length) return false;
    const el = nowyPasekCofnij(doc, o.tekst || `Odebrane: ${doCofniecia.length}.`);
    const zegar = setTimeout(zdejmijCofnij, CZAS_COFNIECIA_MS);
    const moj = pasekCofnij = { el, zegar, zdejmij: () => {} };
    el.querySelector('button').addEventListener('click', async () => {
      if (pasekCofnij !== moj) return;
      zdejmijCofnij();
      let nieUdalo = 0;
      for (const { zd, przed } of doCofniecia) {
        try {
          if (!(await hala.wycofajZKolejki(zd.id))) await hala.zapisz('zlecenie.cofniete', zd.obiekt, { cofa: zd.typ, zdarzenie: zd.id, do: przed.status });
        } catch (e) { nieUdalo += 1; }
      }
      if (nieUdalo && o.komunikat) o.komunikat(`Nie udało się cofnąć ${nieUdalo} z ${doCofniecia.length} — zostały odebrane. Zwróć je pojedynczo.`, 'blad');
      else if (o.cofnieto) o.cofnieto('Cofnięte.');
    });
    return true;
  }
  /* Zapis czynności na zleceniu z paskiem „Cofnij”. Zwraca { zd, pasek } (pasek: false = starszy serwer albo czynność
     nie do cofnięcia — aplikacja może pokazać zwykły komunikat); błędy zapisu rzuca dalej. */
  async function zapiszZCofnieciem(hala, typ, id, dane, opcje) {
    const przed = hala.obiekt('zlecenie', id);
    const zd = await hala.zapisz(typ, id, dane);
    let pasek = false;
    try { pasek = zaproponujCofniecie(hala, zd, przed, opcje); } catch (e) { console.error(e); }     // pasek nie może zepsuć zapisu
    return { zd, pasek };
  }

  // ================================================================ Etap 6a: „Moje zgłoszenia”

  /* Ekran dla Lidera, UR i KJ (w „Więcej”, bez nowego miejsca na dolnym pasku): awarie i zgłoszenia nieprawidłowości
     zgłoszone przez zalogowaną osobę, ze statusem w słowach GK. Źródła: widok telefonu (od razu, także zapisy czekające
     w kolejce) i serwer (GET /api/v1/ja/zgloszenia — starsze niż pamięć aplikacji; serwer oddaje tylko własne). Serwer
     pytamy co najwyżej raz na minutę i bez sieci po cichu zostajemy przy widoku telefonu. */
  const mojeCache = { ja: null, kiedy: 0, lista: [], trwa: false };
  const MOJE_TTL_MS = 60000;
  function kiedyMoje(ms, teraz) {
    if (!ms) return '';
    return H().dataGodzina(ms, teraz);   // §1d pkt 6: „16.12.2026 14:30”
  }
  /* Odwołanie własnej awarii (pomyłka, fałszywy alarm): powód obowiązkowy jak w kontrakcie; serwer i tak odrzuca cudze.
     Recenzja 25.11 (KJ): `novalidate` i własny komunikat w oknie zamiast dymka przeglądarki „Wypełnij to pole”, który zasłaniał przyciski. */
  function odwolajAwarie(hala, id, po) {
    okno(`<form method="dialog" novalidate><h2>Odwołaj awarię</h2>
      <label>Dlaczego odwołujesz? (np. pomyłka)<textarea name="powod" rows="2" maxlength="1000" required></textarea></label>
      <p class="hala-okno-blad" hidden></p>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Zostaw</button><button type="submit" class="czerwony">Odwołaj awarię</button></div></form>`,
    (d, zamknij) => {
      const f = d.querySelector('form');
      f.powod.addEventListener('input', () => { if (f.powod.value.trim()) bladOkna(d, ''); });
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = f.querySelector('[type="submit"]');
        const powod = f.powod.value.trim();
        if (b.disabled) return;
        if (!powod) { bladOkna(d, 'Wpisz, dlaczego odwołujesz awarię.'); f.powod.focus(); return; }
        b.disabled = true;
        try { await hala.zapisz('awaria.anulowana', id, { powod }); zamknij(); if (po) po(); }
        catch (e) { bladOkna(d, (e && e.message) || 'Nie udało się odwołać. Spróbuj jeszcze raz.'); b.disabled = false; }
      });
    });
  }

  function mojeZgloszenia(el, hala) {
    const ja = hala.pracownik && hala.pracownik.id;
    if (mojeCache.ja !== ja) { mojeCache.ja = ja; mojeCache.kiedy = 0; mojeCache.lista = []; }
    const wiersze = H().wierszeMoichZgloszen(['awaria', 'zgloszenie'].flatMap(t => hala.obiekty(t) || []).concat(mojeCache.lista),
      { ja, pracownicy: hala.pracownicy, slowniki: hala.slowniki });
    const teraz = hala.teraz();
    // 1.42.0 (D1): własną awarię (zgłoszona/przyjęta) odwołuje też kontroler i kierownik KJ — przycisk tylko, gdy kontrakt serwera tę rolę przepuszcza.
    const mozeOdwolac = (((hala.kontrakt.zdarzenia || {})['awaria.anulowana'] || {}).role || []).some(r => ((hala.pracownik || {}).role || []).includes(r));
    el.innerHTML = `<h1 data-moje-ekran>Moje zgłoszenia</h1>${wiersze.length ? `<ul class="hala-moje">${wiersze.map(w => `
      <li class="hala-moje-wiersz">
        <div class="gora"><b>${esc(w.tytul)}</b><span class="znacznik ${esc(w.klasa)}">${esc(w.status)}</span></div>
        <div class="slaby">${esc([w.numer, kiedyMoje(w.czasMs, teraz)].filter(Boolean).join(' · '))}${w.oczekuje ? ' · czeka na wysłanie' : ''}</div>
        ${w.opis ? `<div class="opis">${esc(w.opis)}</div>` : ''}
        ${w.szczegol ? `<div class="slaby">${esc(w.szczegol)}</div>` : ''}
        ${w.mozeAnulowac && mozeOdwolac ? `<div><button type="button" class="maly" data-odwolaj="${esc(w.id)}">Odwołaj awarię</button></div>` : ''}
      </li>`).join('')}</ul>` : '<p class="pusto">Brak Twoich zgłoszeń.</p>'}`;
    for (const b of el.querySelectorAll('[data-odwolaj]')) b.addEventListener('click', () => odwolajAwarie(hala, b.dataset.odwolaj, () => mojeZgloszenia(el, hala)));
    if (!mojeCache.trwa && ja && teraz - mojeCache.kiedy > MOJE_TTL_MS && hala.mojeZgloszenia) {
      mojeCache.trwa = true;
      hala.mojeZgloszenia().then(lista => { mojeCache.lista = lista; mojeCache.kiedy = hala.teraz(); },
        () => { mojeCache.kiedy = hala.teraz() - MOJE_TTL_MS + 10000; })     // bez sieci: następna próba za ~10 s
        // Ekran mógł się w międzyczasie zmienić (UR i KJ rysują wszystko w jednym <main>) — przerysowujemy tylko własny.
        .then(() => { mojeCache.trwa = false; if (el.querySelector('[data-moje-ekran]')) mojeZgloszenia(el, hala); });
    }
  }

  // ================================================================ menu po skanie QR maszyny

  /* Otwarte zlecenia działu dla tej maszyny (czysta funkcja): te, które dział może teraz zrobić. Używa
     HalaZlecenia.wiersze — te same filtry co ekran Zleceń (dział, linia, osoba, urlop). */
  function zadaniaMaszyny(wiersze, maszyna) {
    // D56: zlecenie może mieć kilka maszyn — wystarczy, że ta jest wśród nich.
    // 2026-10-26: checklista — maszyny pozycji ze skanem QR (w.maszynySkanu) też się liczą.
    return (wiersze || []).filter(w => w.doZrobienia && !w.przed && ((w.maszyny && w.maszyny.length ? w.maszyny : [w.maszyna]).includes(maszyna)
      || (w.maszynySkanu || []).includes(maszyna)));
  }

  function menuMaszyny(hala, maszyna, opcje) {
    const o = opcje || {};
    const sl = hala.slowniki || {};
    const HZ = global.HalaZlecenia;
    const zadania = HZ && o.zlecenia ? zadaniaMaszyny(HZ.wierszeDla(hala, o.zlecenia()), maszyna) : [];
    const mozeAwarie = ((hala.kontrakt.zdarzenia['awaria.zgloszona'] || {}).role || []).some(r => ((hala.pracownik || {}).role || []).includes(r))
      || ((hala.pracownik || {}).role || []).includes('admin');
    // Pierwszy przycisk = to, co po skanie najpewniej chcesz zrobić (audyt 2026-11-09). Moja awaria „w drodze” na tej maszynie —
    // „Jestem na miejscu” (skan, który właśnie zrobiłeś, jest dowodem obecności, tak jak w ekranie awarii UR); są zadania do
    // wykonania — „Wykonaj zadanie”; inaczej pierwsza jest „Zgłoś awarię”, a zamiast wyszarzonego przycisku jest zdanie.
    const ja = (hala.pracownik || {}).id;
    let awariaMoja = null;
    try {
      const role = (hala.pracownik || {}).role || [];
      const dozwolone = ((hala.kontrakt.zdarzenia['awaria.naprawa_rozpoczeta'] || {}).role || []).some(r => role.includes(r));
      if (o.qr && dozwolone) awariaMoja = (hala.obiekty('awaria') || []).find(a => a.aktywny !== false && a.status === 'przyjeta'
        && (a.dane || {}).maszyna === maszyna && (a.dane || {}).mechanik === ja) || null;
    } catch (e) { awariaMoja = null; }
    const ikAwaria = global.GKIkony ? `<span class="hala-ikona">${global.GKIkony.html('awaria', 18)}</span>` : '';
    okno(`<form method="dialog"><h2>${esc(nazwaMaszyny(sl, maszyna))}</h2>
      <p class="hala-okno-opis">Kod ${esc(maszyna)} — co chcesz zrobić?${zadania.length || awariaMoja ? '' : ' Brak zadań do wykonania przy tej maszynie.'}</p>
      <div class="hala-menu-maszyny">
        ${awariaMoja ? '<button type="button" class="glowny" data-co="na-miejscu">Jestem na miejscu — zacznij naprawę</button>' : ''}
        ${zadania.length ? `<button type="button" ${awariaMoja ? '' : 'class="glowny" '}data-co="zadanie">Wykonaj zadanie (${zadania.length})</button>` : ''}
        <div data-zadania hidden>${zadania.map(z => `<button type="button" data-zlecenie="${esc(z.id)}">${esc(z.tytul)}<span class="hala-okno-opis"> ${esc(z.numer)}${z.terminOpis ? ` · ${esc(z.terminOpis)}` : ''}</span></button>`).join('')}</div>
        ${mozeAwarie ? `<button type="button" class="${awariaMoja || zadania.length ? 'czerwony-kontur' : 'czerwony'}" data-co="awaria">${ikAwaria}Zgłoś awarię</button>` : ''}
        <button type="button" data-co="zgloszenie">Zgłoś nieprawidłowość</button>
      </div>
      <div class="hala-okno-przyciski"><button type="button" data-zamknij>Zamknij</button></div></form>`,
    (d, zamknij) => {
      d.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.zlecenie) { zamknij(); if (o.wykonaj) o.wykonaj(b.dataset.zlecenie, maszyna); return; }
        if (b.dataset.co === 'zadanie') {
          if (zadania.length === 1) { zamknij(); if (o.wykonaj) o.wykonaj(zadania[0].id, maszyna); return; }
          d.querySelector('[data-zadania]').hidden = false;
        }
        if (b.dataset.co === 'na-miejscu' && awariaMoja) {
          b.disabled = true;
          hala.zapisz('awaria.naprawa_rozpoczeta', awariaMoja.id, { qr: o.qr })
            .then(() => { zamknij(); if (o.gotowe) o.gotowe('Naprawa w toku — jesteś na miejscu'); })
            .catch(e => { b.disabled = false; if (o.komunikat) o.komunikat((e && e.message) || 'Nie udało się zapisać. Spróbuj jeszcze raz.'); });
          return;
        }
        if (b.dataset.co === 'awaria') { zamknij(); if (o.awaria) o.awaria(maszyna); else zglosAwarie(hala, maszyna, { gotowe: o.gotowe }); }
        if (b.dataset.co === 'zgloszenie') { zamknij(); zglos(hala, { maszyna, gotowe: o.gotowe }); }
      });
    });
  }

  /* Przycisk „▣ Skanuj maszynę”: skaner (skaner.js) → kod maszyny → menu. Zły kod — komunikat i koniec. */
  async function skanujMaszyne(hala, opcje) {
    const o = opcje || {};
    if (!global.HalaSkaner) { if (o.komunikat) o.komunikat('Brak skanera. Odśwież aplikację.'); return; }
    const tekst = await global.HalaSkaner.skanuj({ tytul: 'Zeskanuj kod QR maszyny', podpowiedz: 'Naklejka z kodem na maszynie' });
    if (tekst === null || tekst === undefined) return;
    // Kod wpisany z naklejki („WT-01”) = skan HALA:M:WT-01 (Hala.kodZeSkanu).
    const k = H().odczytajKod(H().kodZeSkanu ? H().kodZeSkanu(tekst, hala.slowniki) : tekst, hala.slowniki);
    if (k.rodzaj !== 'maszyny' || !k.wpis) { if (o.komunikat) o.komunikat('To nie jest kod maszyny z tego zakładu.'); return; }
    menuMaszyny(hala, k.kod, Object.assign({}, o, { qr: H().kodZeSkanu ? H().kodZeSkanu(tekst, hala.slowniki) : tekst }));
  }

  /* D56 (właściciel 2026-10-13: „niech skanowanie QR będzie bardziej na wierzchu — teraz trzeba go szukać”): pływający
     przycisk „Skanuj QR” na każdym ekranie aplikacji działu (nad dolnym paskiem). Skan maszyny → menu: Wykonaj zadanie
     (skan od razu zapisany w zleceniu jako krok, potem ekran Zleceń), Zgłoś awarię, Zgłoś nieprawidłowość.
     opcje: { zlecenia: () => {dzial, linia?}, otworzZlecenia: () => …, komunikat: t => …, awaria?: maszyna => …, akcja?: () => bool }.
     akcja: aplikacja może przejąć dotknięcie na swoim ekranie (KJ: skan stanowiska na Pulpicie i w Próbkowaniu, 2026-11-27) —
     zwraca true, gdy obsłużyła; inaczej zwykłe menu maszyny. */
  /* Recenzja kodu 7/8.12 (19): pasek „Skanuj QR”, dymek i „Cofnij” stoją nad wstęgą połączenia o --wstega-wys (24 px = jedna linijka,
     hala.css). Na telefonie 320–360 px (i przy dłuższym tekście także na 375 px: „Serwer nie odpowiada od … · 2 zapisy czekają…”) wstęga
     ma 2–3 linijki (40–56 px), więc pasek skanu zasłaniał jej górną linijkę. Zmienna dostaje prawdziwą wysokość wstęgi; jedna linijka
     i brak wstęgi — wartość z hala.css jak dotąd. */
  function pilnujWstegi(doc) {
    if (typeof doc.querySelector !== 'function' || typeof global.ResizeObserver !== 'function') return;   // atrapy DOM w testach Node
    const w = doc.querySelector('.hala-polaczenie');
    if (!w || !doc.body.style || typeof doc.body.style.setProperty !== 'function') return;
    const ustaw = () => {
      const h = Math.ceil(w.getBoundingClientRect().height);
      if (h > 24 && !w.classList.contains('ok')) doc.body.style.setProperty('--wstega-wys', h + 'px');
      else doc.body.style.removeProperty('--wstega-wys');
    };
    new global.ResizeObserver(ustaw).observe(w);
    ustaw();
  }

  function przyciskSkanu(hala, opcje) {
    const o = opcje || {};
    const doc = global.document;
    if (!doc || !global.HalaSkaner) return null;
    let b = doc.getElementById('hala-skan-fab');
    if (!b) {
      b = doc.createElement('button');
      b.type = 'button'; b.id = 'hala-skan-fab'; b.className = 'hala-skan-fab';
      doc.body.classList.add('hala-ma-skan');          // D64: miejsce pod listą i nad komunikatami (hala.css)
      b.setAttribute('aria-label', 'Skanuj QR maszyny');
      b.innerHTML = '<span class="ik" aria-hidden="true">' + (global.GKIkony ? global.GKIkony.html('skan', 24) : '') + '</span><span class="napis">Skanuj QR</span>';
      doc.body.appendChild(b);
      pilnujWstegi(doc);
    }
    const pokaz = () => { b.hidden = !hala.zalogowany(); };
    // Przegląd 2026-12-05 (W1): przycisk powstaje przed hala.start(), a sesja przywrócona z pamięci nie wysyła „sesja” — przycisk
    // zostawał schowany do ponownego logowania. start() zawsze liczy kolejkę („kolejka”), potem łączy się z serwerem („polaczenie”),
    // więc widoczność sprawdzamy też wtedy. Obejścia w aplikacjach (pokaż po start()) są teraz zbędne, ale nie szkodzą.
    for (const zd of ['sesja', 'kolejka', 'polaczenie']) hala.na(zd, pokaz);
    pokaz();
    b.onclick = () => {
      if (!hala.zalogowany()) { pokaz(); return; }
      if (typeof o.akcja === 'function' && o.akcja()) return;
      skanujMaszyne(hala, { zlecenia: o.zlecenia, komunikat: o.komunikat, gotowe: o.komunikat, awaria: o.awaria,
        wykonaj: async (zid, maszyna) => {
          const t = global.HalaZlecenia ? await global.HalaZlecenia.zaliczSkan(hala, zid, maszyna) : '';
          if (o.otworzZlecenia) o.otworzZlecenia();
          if (o.komunikat && t) o.komunikat(t);
        } });
    };
    return b;
  }

  global.HalaDzialania = { przyciskSkanu, historia, wierszeHistorii, zglos, odlozNarzedzia, odbierzNarzedzia, zglosAwarie, menuMaszyny,
                           zadaniaMaszyny, skanujMaszyne, mojeZgloszenia, zapiszZCofnieciem, zaproponujCofniecie, zaproponujCofniecieWielu, dzialOsoby, OPISY_ZDARZEN, przekaz, rozdziel, osobyDzialu, zdjeciaPrzekazania };
  if (typeof module !== 'undefined' && module.exports) module.exports = { HalaDzwieki: global.HalaDzwieki, HalaDzialania: global.HalaDzialania };
})(typeof window !== 'undefined' ? window : globalThis);
