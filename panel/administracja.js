/* Panel Zarządczy GK — ekran administracji (rola admin; D49: kierownik zakładu, lider UR i kierownik KJ — tylko Pracownicy
   ze swoim zespołem, zakres z huba, wspolne/klient/zespol.js). 2026-09-28: login to imię i nazwisko (D26),
   więc pracowników, hasła startowe i karty prowadzi się tutaj, a nie tylko plikiem wspolne/narzedzia/zaladuj.py.

   Logowania (logowanie R1, 2026-11-10): tylko do odczytu — dziennik logowań (bez haseł), lista kont z hasłem startowym, niespójności.

  Cztery części (UI etap 2, właściciel 2026-10-12 — wcześniej sześć chipów):
   - Pracownicy: dodaj, zmień dane, role, linie, hasło ekranu, karta (zgubiona → usuń), wyłącz konto, odblokuj po złych hasłach.
     Hub: GET/POST /api/v1/admin/… przez hala.admin (rolę sprawdza hub). Haseł i kart nie widać — w bazie są tylko skróty.
     Od 2026-11-26 PIN-ów nie ma (logowanie tylko hasłem): bez „Resetuj tylko PIN” i bez pola PIN osoby.
     🖨 przy osobie i „🖨 Identyfikatory” — kody HALA:P do logowania skanem w Liderze, UR i KJ (właściciel 2026-10-20).
   - Maszyny (bez linii i stanowisk — 2026-10-12): słownik przez zdarzenia slownik.zapisany / slownik.usuniety.
     „🖨 Drukuj etykiety” drukuje naklejki QR (dawny chip „Etykiety QR” — te same opcje i ten sam druk).
   Od 2026-12-10 cały ekran nazywa się „Ustawienia” (dawna Administracja; kod widoku 'administracja', id menu-administracja bez zmian),
   części w grupach Moje konto (kod 'konto') · Ludzie · Zakład · Serwer; kody części w kodzie bez zmian:
   - „Progi alarmów” (kod 'ustawienia'): progi alarmów i sieć zakładu (hub sprawdza zakresy przy zapisie). Godziny zmian od P21
     (audyt 10.12) — w „Plan zmian” (dodajGodzinyZmian).
   - „Plan zmian” (kod 'plan', D95; Menedżer i Kierownik zakładu): siatka dzień × zmiana, własne godziny zmiany w dniu, dni inne niż
     zwykle (daty), podgląd „co się zmieni” w zleceniach stałych. Zapis: słownik plan_zmian.
   - „Serwer” (kod 'serwis', dawny Serwis, do 2026-12-10 „Ustawienia”) — dwie zwijane części, nad nimi niezwinięty alarm „Sieć zakładu”, pod nimi formularze
     „Tunel i GitHub” oraz „Kopie poza komputerem” (etap 2: folder, przechowywanie zdjęć, „Zrób kopię teraz” — GET/POST
     /api/v1/admin/kopie), przeniesione z dawnych Ustawień, bo to ustawienia techniczne:
     · Dostęp z telefonów (D33): stan tunelu, adresy aplikacji na GitHub Pages z kodami QR (🖨 przy każdej i „Drukuj
       wszystkie”), „Wyślij aplikacje na
       GitHub”, wersja na Pages, logowanie z internetu (D35). Ustawienia tunelu i tokenów — Serwer → „Tunel i GitHub”
       (tokeny nigdy nie wracają z huba).
     · Połączenia GK (D32): klucze programów GK Trasy i GK Flota, które biorą konta z huba (wspolne/GK-KONTA.md §3).
       Jedno konto osoby we wszystkich aplikacjach GK — role transportu w oknie osoby, w osobnych grupach.
       GK Czytnik (od 3.13, D52) działa bez logowania i bez klucza — tu tylko informacja (dawniej, D40, logował się
       kontem GK — GK-KONTA.md §6, D79). GK Foto wycofane 2026-11-18.
   - Nad wszystkim czerwona wstęga alarmów huba (GET /api/v1/admin/alarmy): kopia, adres na Pages, token GitHub, miejsce —
     przy alarmie „Pokaż” prowadzi do części, w której się go naprawia (W.alarmyAdmina → gdzie).
   Co pokazać i czy formularz jest dobry, liczy widok.js (testy: panel/testy/widok-testy.js). */

(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, $, esc } = P;

  let czesc = 'konto';
  let lista = null, twojAdres = '', wczytuje = false, bladListy = '', bladListyCzas = 0;
  // D49: zakres zarządzającego z huba (GET /admin/pracownicy → zakres): role do nadania, linie (mistrz), czy usuwa.
  let zakres = null;
  const jestAdmin = () => !!(hala.pracownik && (hala.pracownik.role || []).includes('admin'));
  const uprawnienia = osoba => HalaZespol.uprawnieniaOsoby(jestAdmin() ? null : (zakres || { admin: false, role: [], linie: null }),
                                                  osoba, hala.pracownik && hala.pracownik.id);
  let szukaj = '', nieaktywni = false, szukajMaszyn = '', rodzajMaszyn = '';
  // Czytelność 2 (pkt 4): wybrany dział na liście Pracowników — na osobę w urządzeniu (klucz hala.panel.pracownicy.<id>, jak hala.panel.filtry.<id>).
  let dzialWybrany = null;
  const kluczDzialu = () => `hala.panel.pracownicy.${(hala.pracownik && hala.pracownik.id) || ''}`;
  const dzialPracownikow = () => {
    if (dzialWybrany === null) dzialWybrany = (P.pamiec && P.pamiec.czytaj(kluczDzialu())) || '';
    return dzialWybrany;
  };

  async function wczytajPracownikow() {
    if (wczytuje) return;
    wczytuje = true;
    try {
      const r = await hala.admin('GET', '/api/v1/admin/pracownicy');
      lista = r.pracownicy; twojAdres = r.twoj_adres || ''; zakres = r.zakres || null; bladListy = '';
    } catch (e) {
      bladListy = P.komunikatBledu(e); bladListyCzas = Date.now();
    } finally {
      wczytuje = false;
      P.narysuj();
    }
  }

  /* Alarmy huba (etap 2): czerwona wstęga nad wszystkimi częściami Administracji — kopia poza komputerem, adres huba na
     Pages, token GitHub, miejsce na dysku. Komputer w biurze stoi bez opieki; to, co psuje się po cichu, ma krzyczeć.
     Odświeżane co minutę, gdy Administracja jest otwarta (hub wysyła też push, najwyżej raz na 6 h). */
  let alarmy = [], alarmyCzas = 0, wczytujeAlarmy = null;
  function wczytajAlarmy() {
    if (wczytujeAlarmy) return wczytujeAlarmy;        // trwające odczytanie — ten sam wynik (pokazAlarm czeka na niego)
    alarmyCzas = Date.now();
    wczytujeAlarmy = (async () => {
      try { alarmy = W.alarmyAdmina((await hala.admin('GET', '/api/v1/admin/alarmy')).alarmy); wpiszAlarmyDoDzwonka(); }
      catch (e) { /* bez sieci zostaje ostatnia wstęga — pasek połączenia i tak mówi, że huba nie ma */ }
      finally { wczytujeAlarmy = null; rysujAlarmy(); }
    })();
    return wczytujeAlarmy;
  }
  /* A7 (decyzja właściciela 11.12: „w obu panelach w Ustawieniach + dzwonek”): alarm huba (kopia, adres na Pages, token, miejsce) zostaje
     wstęgą w Ustawieniach i trafia też do dzwonka „Powiadomienia” tego, kto go dziś widzi (Menedżer — GET /api/v1/admin/alarmy jest tylko
     dla niego). Raz dziennie na alarm (klucz z datą), dopóki trwa; wpis prowadzi do Ustawień, do części, w której się go naprawia (#administracja).
     Alarmy sprawdzamy po zalogowaniu i co 10 minut także przy zamkniętych Ustawieniach (dotąd tylko przy otwartych). */
  function wpiszAlarmyDoDzwonka() {
    if (!window.HalaKonto || !HalaKonto.dodajPowiadomienie || !jestAdmin()) return;
    const l = Hala.lokalny(hala.teraz ? hala.teraz() : Date.now());
    const dzien = `${l.rok}-${String(l.miesiac).padStart(2, '0')}-${String(l.dzien).padStart(2, '0')}`;
    for (const a of alarmy) {
      HalaKonto.dodajPowiadomienie(hala, { klucz: `alarm|${a.kod}|${dzien}`, rodzaj: 'alarm', tytul: a.tytul, tresc: P.sciezka(a.opis || ''),
                                           adres: '#administracja', pilne: true });
    }
  }
  setInterval(() => { if (jestAdmin() && Date.now() - alarmyCzas >= 10 * 60000) wczytajAlarmy(); }, 60000);
  function rysujAlarmy() {
    const el = $('admin-alarmy');
    if (!el) return;
    // UI etap 2: „Pokaż” przy alarmie — od kiedy dostęp z telefonów siedzi w zwiniętym Serwisie, sam napis „Administracja →
    // Serwis → …” to za mało; przycisk przełącza część, rozwija ją i przewija do miejsca naprawy.
    // P-48 (2026-12-06): tekst w osobnym elemencie — „Pokaż” stoi przy prawej krawędzi banera (telefon: pod tekstem), nie w środku zdania.
    // D1 (decyzja właściciela 8.12): „Tytuł — treść” jak w GK Trasy i GK Flota (treść kopii zaczyna się małą literą); „Pokaż” nie stoi
    // w części, do której prowadzi (w Ustawieniach odsyłał do samego siebie).
    const trescAlarmow = alarmy.map(a => `<p><span class="alarm-tekst"><b>${esc(a.tytul)}</b>${a.opis ? ` — ${esc(a.opis)}` : ''}</span>${a.gdzie && a.gdzie.czesc !== czesc
      ? ` <button type="button" class="maly" data-alarm-czesc="${esc(a.gdzie.czesc)}" data-alarm-sekcja="${esc(a.gdzie.sekcja)}">Pokaż</button>` : ''}</p>`).join('');
    const tresc = P.sciezka(trescAlarmow);   // ścieżki z serwera na telefonie przez „Więcej”
    if (el.dataset.tresc === tresc) return;
    el.dataset.tresc = tresc;
    el.innerHTML = tresc;
    el.hidden = !alarmy.length;
  }
  $('admin-alarmy').addEventListener('click', ev => {
    const b = ev.target.closest('[data-alarm-czesc]');
    if (b) pokaz(b.dataset.alarmCzesc, b.dataset.alarmSekcja);
  });

  /* Przejście do części (chip) — czyści treść, żeby rysowanie zaczęło od szkieletu tej części. */
  function przejdz(nowa) {
    if (czesc === 'serwis' && nowa !== 'serwis') nowyKlucz = null;   // klucz programu znika z ekranu
    czesc = nowa;
    naLiscie = false;   // K-P11: wejście w część (z listy, chipem, „Pokaż” przy alarmie, z powiadomienia) — telefon pokazuje część, nie listę
    if (P.zapamietajEkran) P.zapamietajEkran();     // P29
    const el = $('admin-tresc');
    el.innerHTML = ''; delete el.dataset.odcisk;
    // Wejście w Serwis — od razu świeży stan tunelu i nowa próba Połączeń GK.
    if (czesc === 'serwis') { polaczenia = null; bladPolaczen = ''; dostepCzas = 0; }
    rysuj();
  }

  /* „Pokaż” przy alarmie: część + miejsce w niej (Serwis — rozwinięta część „dostep” / „polaczenia”; Ustawienia —
     id formularza). Bez przewinięcia administrator szukałby formularza tokenu pod godzinami zmian. */
  function pokaz(nowa, sekcja) {
    if (nowa === 'serwis' && sekcja) serwisOtwarte[KARTA_FORMULARZA[sekcja] || sekcja] = true;
    przejdz(nowa);
    if (sekcja === 'formularz-dostepu') otworzDlaSerwisu();   // token GitHub leży w zwiniętym „Dla serwisu” (czytelność 2)
    const cel = nowa === 'serwis' ? ($(`serwis-${sekcja}`) || $(sekcja)) : sekcja && $(sekcja);
    if (cel) cel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  const telefon = () => !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches);   // próg dolnego paska (hala.css)
  function rysuj() {
    // D49: kierownik zakładu / UR / KJ — tylko Pracownicy (jego zespół); bez alarmów huba i ustawień.
    // Chipy, gdy części jest więcej niż jedna (D60: checklisty lidera są w Zlecenia → Zapisane, nie tutaj).
    const admin = jestAdmin();
    const dostepne = W.czesciAdministracji(P.dostepAdministracji());
    czesc = W.czescAdministracji(czesc, dostepne);
    // Sama jedna część (Prezes, konto bez innych praw: Moje konto) — bez chipów, od razu treść.
    // 21.12: pod „Moje konto” pozycja „Kody QR aplikacji” (okno, nie część) — Prezes ma wtedy spis z dwiema pozycjami.
    // 22.12 (właściciel: „Tylko w menu”): na telefonie Kody QR są na górze „Więcej” — bez dubla w Ustawieniach; na komputerze
    // w grupie „Moje konto” spisu (Moje konto, Kody QR aplikacji).
    const kodyWSpisie = dostepne.includes('konto') && !telefon();
    $('admin-chipy').hidden = dostepne.length + (kodyWSpisie ? 1 : 0) < 2;
    rysujZespol(admin || czesc !== 'pracownicy');
    for (const b of document.querySelectorAll('#admin-chipy .chip')) {   // tylko chipy części — chipy działów w Pracownikach mają swoje
      b.hidden = 'kodyAplikacji' in b.dataset ? !kodyWSpisie : !dostepne.includes(b.dataset.czesc);
      if ('kodyAplikacji' in b.dataset) continue;
      b.setAttribute('aria-pressed', String(b.dataset.czesc === czesc));
      // Telefon: chipy w jednym przewijanym rzędzie (panel.css) — wybrany ma być widać, nie schowany za krawędzią.
      if (b.dataset.czesc === czesc && b.scrollIntoView) { try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* stara przeglądarka */ } }
    }
    // Audyt 0529: „Odrzucone zapisy” pod nagłówkiem „Serwer” tylko u osoby z częściami serwera (Menedżer); u Prezesa i Kierownika
    // zakładu sama ta karta pod „Serwer” myliła się z „Serwer GK” — wtedy stoi na końcu grupy „Ludzie” (ten sam chip i kod części).
    const odrz = document.querySelector('#admin-chipy .chip[data-czesc="odrzucone"]');
    const grupaOdrz = document.querySelector(`#admin-chipy .admin-grupa[data-grupa="${
      ['serwer_gk', 'serwis', 'logowania'].some(c => dostepne.includes(c)) ? 'serwer' : 'ludzie'}"]`);
    if (odrz && grupaOdrz && odrz.parentNode !== grupaOdrz) grupaOdrz.appendChild(odrz);
    // Czytelność 2 (pkt 13): grupa bez widocznych chipów znika razem z nagłówkiem (kierownik zakładu nie ma „Serwera”).
    for (const g of document.querySelectorAll('#admin-chipy .admin-grupa')) g.hidden = ![...g.querySelectorAll('.chip')].some(b => !b.hidden);
    rysujWybor();
    if (!admin) { alarmy = []; rysujAlarmy(); }
    else if (Date.now() - alarmyCzas > 60000) wczytajAlarmy(); else rysujAlarmy();
    const el = $('admin-tresc');
    // D60: checklisty lidera przeniesione do Zlecenia → Zapisane (checklisty.js rysuje je tam).
    if (czesc === 'konto') rysujKonto(el);
    else if (czesc === 'serwer_gk') rysujSerwerGK(el);
    else if (czesc === 'pracownicy') rysujPracownikow(el);
    else if (czesc === 'urlopy') { if (P.widoki.urlopy) P.widoki.urlopy.rysuj(el); }
    else if (czesc === 'maszyny') rysujMaszyny(el);
    else if (czesc === 'logowania') rysujLogowania(el);
    else if (czesc === 'odrzucone') rysujOdrzuconeZapisy(el);
    else if (czesc === 'kody') rysujKody(el);
    else if (czesc === 'serwis') rysujSerwis(el);
    else if (czesc === 'plan') rysujPlan(el);
    else if (czesc === 'rcp_slowniki') { if (P.widoki.rcp && P.widoki.rcp.slowniki) P.widoki.rcp.slowniki(el); }   // 14.12: rcp.js
    else if (czesc === 'role') { if (P.widoki.role) P.widoki.role.rysuj(el); }   // K-P12: zwykła część, nie okno
    else rysujUstawienia(el);
  }

  /* K-P11 (wybór właściciela 2026-12-07): Ustawienia na telefonie zaczynają się listą dużych przycisków jeden pod drugim zamiast rzędu
     chipów; po wyborze otwiera się część z przyciskiem powrotu do listy („Ustawienia” (powrót)). Lista powstaje z tych samych chipów (kody, ikony,
     nazwy, grupy — jedno źródło), a co pokazać, rozstrzyga CSS (≤ 820 px, klasy `z-lista` i `na-liscie`) — na komputerze zostają chipy.
     Grupa z nagłówkiem (Ludzie, Zakład, od P-8 17.12 także Serwer) dostaje mały tytuł; grupa bez nagłówka (Aktualizacja serwera) — sam przycisk,
     odsunięty od poprzedniej grupy; od 22.12 „Moje konto” ma nagłówek na komputerze (Moje konto, Kody QR aplikacji — jak w Strefie), na
     telefonie sam przycisk (Kody QR są tam tylko w „Więcej”). Bez listy: jedna część (Prezes — samo Moje konto). */
  let naLiscie = true;
  function rysujWybor() {
    const widok = $('administracja'), wybor = $('admin-wybor');
    const zLista = !$('admin-chipy').hidden;
    widok.classList.toggle('z-lista', zLista);
    widok.classList.toggle('na-liscie', zLista && naLiscie);
    // Nagłówki grup tylko wtedy, gdy grup jest więcej niż jedna z nagłówkiem (lider UR: Moje konto + Urlopy — słowo „Ludzie” nic nie porządkuje).
    const zNaglowkiem = [...document.querySelectorAll('#admin-chipy .admin-grupa')].filter(g => !g.hidden && g.querySelector('.admin-grupa-nazwa'));
    widok.classList.toggle('z-grupami', zLista && zNaglowkiem.length > 1);
    // „Kody QR aplikacji” na liście tylko na komputerze: na telefonie chip jest ukryty (kodyWSpisie), bo tam są na górze „Więcej”
    // (właściciel 22.12: „Tylko w menu”). Od 22.12 komputer też pokazuje listę (jak Strefa) — pozycja otwiera okno, nie część.
    const chipy = [...document.querySelectorAll('#admin-chipy .chip')].filter(b => !b.hidden);
    const nazwa = b => b.textContent.trim();
    const wybrany = chipy.find(b => b.dataset.czesc === czesc);
    $('admin-nazwa-czesci').textContent = wybrany ? nazwa(wybrany) : '';
    rysujGlowe(wybrany ? nazwa(wybrany) : '');
    // P-8 (17.12): otwarta część dla CSS — szeroka tabela Ról zwęża spis po lewej do samych ikon (podpis zostaje w dymku i dla czytnika ekranu).
    widok.dataset.czesc = czesc || '';
    for (const b of chipy) if (!b.title) b.title = nazwa(b);
    const odcisk = zLista ? chipy.map(b => b.dataset.czesc).join() + (widok.classList.contains('z-grupami') ? '+g' : '') : '';
    if (wybor.dataset.odcisk === odcisk) return;
    wybor.dataset.odcisk = odcisk;
    // 22.12 (jak w Strefie): każdy wiersz listy kończy szara strzałka › — „tu wchodzisz dalej”.
    const przycisk = (b, klasa) => `<button type="button" class="admin-drzwi-przycisk${klasa}" ${'kodyAplikacji' in b.dataset
      ? 'data-kody-aplikacji' : `data-czesc="${esc(b.dataset.czesc)}"`}>${
      P.ik((b.querySelector('[data-ikona]') || { dataset: {} }).dataset.ikona || 'ustawienia')}<span>${esc(nazwa(b))}</span>${P.ik('szewron-prawo')}</button>`;
    wybor.innerHTML = zLista ? [...document.querySelectorAll('#admin-chipy .admin-grupa')].map((g, i) => {
      const w = chipy.filter(b => g.contains(b));
      const zGrupami = widok.classList.contains('z-grupami');
      let tytul = zGrupami && (g.querySelector('.admin-grupa-nazwa') || {}).textContent;
      if (!w.length) return '';
      // Grupa jednej pozycji o tej samej nazwie (na telefonie „Moje konto” bez Kodów QR) — sam przycisk, bez powtórzonego nagłówka.
      if (tytul && w.length === 1 && nazwa(w[0]) === tytul) tytul = '';
      return tytul ? `<h3 class="admin-grupa-nazwa">${esc(tytul)}</h3>${w.map(b => przycisk(b, '')).join('')}`
        : w.map(b => przycisk(b, i && zGrupami ? ' osobno' : '')).join('');
    }).join('') : '';
  }
  /* Porządek Ustawień (właściciel 2026-12-17): nagłówek części — tytuł i jedno zdanie (W.opisCzesciUstawien); bez chipów (Prezes — samo
     Moje konto) tytułem jest nazwa części. Na telefonie tytuł stoi w .admin-powrot (CSS chowa h3), zdanie zostaje. */
  function rysujGlowe(tytul) {
    const dzialy = ((hala.kontrakt && hala.kontrakt.stale) || {}).dzialy || [];
    const kierownikDzialu = czesc === 'urlopy' && !jestAdmin() && window.Hala && Hala.dzialyKierownika
      && Hala.dzialyKierownika(hala.pracownik && hala.pracownik.role, dzialy) !== null;
    const t = tytul || (czesc === 'konto' ? 'Moje konto' : '');
    const opis = W.opisCzesciUstawien(czesc, { kierownikDzialu });
    if ($('admin-tytul-czesci').textContent !== t) $('admin-tytul-czesci').textContent = t;
    if ($('admin-opis-czesci').textContent !== opis) $('admin-opis-czesci').textContent = opis;
    $('admin-opis-czesci').hidden = !opis;
    $('admin-glowa').hidden = !t && !opis;
  }
  const naGore = () => { try { window.scrollTo(0, 0); $('administracja').querySelector('section').scrollTop = 0; } catch (e) { /* stara przeglądarka */ } };
  $('admin-wybor').addEventListener('click', ev => {
    if (ev.target.closest('[data-kody-aplikacji]')) { HalaKonto.aplikacjeNaTelefon(hala, { aplikacja: 'panel', komunikat: P.komunikat }); return; }
    const b = ev.target.closest('[data-czesc]');
    if (!b) return;
    przejdz(b.dataset.czesc); naGore();
    $('admin-wstecz').focus({ preventScroll: true });
  });
  $('admin-wstecz').addEventListener('click', () => {
    const skad = czesc;
    naLiscie = true; rysuj(); naGore();
    if (P.zapamietajEkran) P.zapamietajEkran();     // P29
    const b = $('admin-wybor').querySelector(`[data-czesc="${skad}"]`);
    if (b) b.focus({ preventScroll: true });
  });
  // Pozycja „Ustawienia” (menu, lista „Więcej”) zawsze prowadzi do listy części (także z otwartej części — jak „do początku”).
  $('menu-administracja').addEventListener('click', () => { naLiscie = true; if (!$('administracja').hidden) rysuj(); });

  /* Serwer GK (wydanie 5, właściciel 17.12): pierwsza pozycja Ustawień, tylko Menedżer — wersja zainstalowana i najnowsza, „Zaktualizuj
     teraz” (to samo potwierdzenie co dawny przycisk w Dostępie z telefonów), stan prośby i ostatnia aktualizacja. Karta z gk-serwer.js
     (ta sama w GK Strefa Płyt); hub: GET /api/v1/admin/serwer, POST /api/v1/admin/serwer/aktualizuj (403 dla innych ról). Karta sama
     odświeża się co 15 s (w trakcie aktualizacji co 5 s) i zatrzymuje, gdy zniknie z ekranu. */
  let serwerGK = null;
  function rysujSerwerGK(el) {
    if (el.dataset.odcisk === 'serwer_gk' && el.querySelector('.gk-serwer-pole')) return;
    if (serwerGK) serwerGK.zatrzymaj();
    el.dataset.odcisk = 'serwer_gk';
    el.innerHTML = '<div class="gk-serwer-pole"></div>';
    if (!window.GKSerwer) { el.firstChild.innerHTML = '<p class="pusto">Odśwież stronę — brakuje pliku karty serwera.</p>'; return; }
    serwerGK = window.GKSerwer.karta(el.firstChild, {
      pobierz: () => hala.admin('GET', '/api/v1/admin/serwer'),
      aktualizuj: async () => { await hala.admin('POST', '/api/v1/admin/serwer/aktualizuj', {}); dostepCzas = 0; return hala.admin('GET', '/api/v1/admin/serwer'); },
      potwierdz: (t, tresc, tak) => P.potwierdz(t, tresc, tak),
      komunikat: (t, r) => P.komunikat(t, r),
      komunikatBledu: e => P.komunikatBledu(e),
      klasy: { karta: 'admin-linia admin-karta', naglowek: 'h3', plakietka: k => `znacznik ${k}`, tekst: 'slaby', alarm: 'tekst-alarm', przycisk: 'glowny' },
    });
  }

  /* Moje konto (właściciel 2026-12-10; standard rodziny 11.12, STYL-GK §3): wspólna karta HalaKonto.sekcjaKonta (konto.js — ta sama
     w GK Produkcja, UR i KJ): kto, dodatki („Kody QR aplikacji” — tylko komputer, telefon ma je na dole „Więcej”; „Nie wysłane”, gdy hub coś
     odrzucił), Zmień hasło obok Wyloguj. Karta w osobnym dziecku #admin-tresc: sekcjaKonta zostawia swoją klasę na elemencie, a #admin-tresc
     dzielą wszystkie części Ustawień. */
  function rysujKonto(el) {
    if (el.dataset.odcisk === 'konto') return;
    el.dataset.odcisk = 'konto';
    el.innerHTML = '<div data-moje-konto></div>';
    // 21.12 (właściciel): bez „Kody QR aplikacji” w środku Moje konto — telefon: góra „Więcej”, komputer: osobna pozycja Ustawień pod Moje konto.
    HalaKonto.sekcjaKonta(el.firstElementChild, hala, { aplikacja: 'panel', komunikat: P.komunikat, wyloguj: P.wyloguj });
  }

  // ------------------------------------------------------------ logowania i kody QR (STYL-GK §8)

  /* Logowanie R1 (2026-11-10): „Logowania” — tylko do odczytu, tylko administrator (GET /api/v1/admin/logowania). Dziennik: kto, kiedy,
     skąd — bez haseł i PIN-ów; lista kont z hasłem startowym (bez haseł); niespójności wykryte w dzienniku. Szkielet budowany raz na
     wejście w część; lista rysowana osobno, żeby odświeżenie nie zabierało fokusu. Co pokazać — W.logowania (testowane). */
  let dziennikLogowan = null, bladLogowan = '', wczytujeLogowania = false, filtrLogowan = { wynik: '', zrodlo: '' };
  function rysujLogowania(el) {
    if (el.querySelector('[data-karta="logowania"]')) return;
    const opcje = (lista) => lista.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
    el.innerHTML = `<section class="admin-linia admin-karta" data-karta="logowania-startowe">
        <h3>Hasła startowe</h3>
        <p class="slaby" id="logowania-startowe-opis">Wczytuję…</p>
        <div id="logowania-startowe" class="lista"></div>
      </section>
      <section class="admin-linia admin-karta" data-karta="logowania-niespojnosci" id="logowania-niespojnosci" hidden></section>
      <section class="admin-linia admin-karta" data-karta="logowania">
        <h3>Dziennik logowań</h3>
        <p class="slaby">Wpisy leżą 90 dni, adres widzi tylko Menedżer.</p>
        <div class="admin-pasek">
          <label>Wynik <select id="logowania-wynik">${opcje([['', 'wszystkie'], ['ok', 'udane'], ['zle_haslo', 'złe hasło'], ['zly_pin', 'zły PIN'],
            ['wymagane_haslo', 'wymagane hasło'], ['pauza', 'pauza'], ['seria', 'serie złych prób'], ['nieznany', 'nieznany identyfikator']])}</select></label>
          <label>Skąd <select id="logowania-zrodlo">${opcje([['', 'wszędzie'], ['zaklad', 'sieć zakładu'], ['internet', 'internet'], ['lokalny', 'ten komputer']])}</select></label>
          <button type="button" class="maly" data-akcja="odswiez-logowania">Odśwież</button>
        </div>
        <div id="logowania-lista" class="lista"><p class="pusto">Wczytuję…</p></div>
      </section>`;
    for (const id of ['logowania-wynik', 'logowania-zrodlo']) {
      const w = $(id);
      w.value = filtrLogowan[id === 'logowania-wynik' ? 'wynik' : 'zrodlo'];
      w.addEventListener('change', () => { filtrLogowan = { wynik: $('logowania-wynik').value, zrodlo: $('logowania-zrodlo').value }; wczytajLogowania(); });
    }
    wczytajLogowania();
  }
  async function wczytajLogowania() {
    if (wczytujeLogowania) return;
    wczytujeLogowania = true;
    try {
      const q = new URLSearchParams({ limit: '200', dni: '7' });
      if (filtrLogowan.wynik) q.set('wynik', filtrLogowan.wynik);
      if (filtrLogowan.zrodlo) q.set('zrodlo', filtrLogowan.zrodlo);
      dziennikLogowan = await hala.admin('GET', `/api/v1/admin/logowania?${q}`); bladLogowan = '';
      // P19 (audyt 10.12): PIN-ów nie ma od 26.11 — „zły PIN” w filtrze tylko, gdy taki wpis jest w dzienniku (lista bez filtra wyniku).
      const zp = document.querySelector('#logowania-wynik option[value="zly_pin"]');
      if (zp && !filtrLogowan.wynik) zp.hidden = !W.maWynikLogowania(dziennikLogowan, 'zly_pin');
    } catch (e) { bladLogowan = P.komunikatBledu(e); }
    finally { wczytujeLogowania = false; rysujListeLogowan(); }
  }
  function rysujListeLogowan() {
    const lista = $('logowania-lista');
    if (!lista || czesc !== 'logowania') return;
    if (bladLogowan && !dziennikLogowan) {
      lista.innerHTML = `<p class="pusto">${esc(bladLogowan)}</p>`;
      $('logowania-startowe-opis').textContent = bladLogowan;
      return;
    }
    const w = W.logowania(dziennikLogowan);
    $('logowania-startowe-opis').textContent = w.niedostepne ? w.podsumowanie : w.startowePodsumowanie;
    $('logowania-startowe').innerHTML = w.startowe.map(x => `
      <article class="admin-osoba" data-konto="${esc(x.id)}">
        <div class="opis"><div><b>${esc(x.nazwa)}</b> <span class="slaby">${esc(x.role)}</span></div>
          <div class="szczegoly"><span>Hasło startowe ${esc(x.opis)}</span>${x.poTerminie ? '<span class="znacznik uwaga">Dłużej niż 7 dni</span>' : ''}</div></div>
      </article>`).join('');
    const nie = $('logowania-niespojnosci');
    nie.hidden = !w.niespojnosci.length;
    nie.innerHTML = w.niespojnosci.length ? `<h3>Do sprawdzenia</h3>` + w.niespojnosci.map(n => `<p class="slaby"><span class="znacznik uwaga">Uwaga</span> ${esc(n.opis)}</p>`).join('') : '';
    if (w.niedostepne) { lista.innerHTML = ''; return; }
    if (w.pusto) { lista.innerHTML = '<p class="pusto">Brak wpisów w tym okresie.</p>'; return; }
    lista.innerHTML = `<p class="slaby">${esc(w.podsumowanie)}</p>` + w.wiersze.map(z => `
      <article class="admin-osoba" data-wpis="${esc(z.id)}">
        <div class="opis">
          <div><b>${esc(z.kto)}</b> <span class="slaby">${esc(z.kiedy)} · ${esc(z.program)}</span></div>
          <div class="szczegoly"><span class="znacznik ${z.klasa}">${esc(z.wynik)}</span>
            ${z.metoda ? `<span>${esc(z.metoda)}</span>` : ''}${z.zrodlo ? `<span class="slaby">${esc(z.zrodlo)}${z.adres ? ' · ' + esc(z.adres) : ''}</span>` : ''}
            ${z.uwaga ? `<span class="slaby">${esc(z.uwaga)}</span>` : ''}</div>
        </div>
      </article>`).join('');
  }

  /* Odrzucone zapisy (właściciel 2026-12-14): cicha karta do sprawdzenia — Prezes, Menedżer, Kierownik zakładu. Tylko odczyt
     GET /api/v1/panel/zapisy-odrzucone; bez liczników, plakietek i powiadomień, bez „Ponów” i bez kasowania (dane w bazie zostają).
     Co pokazać — W.odrzuconeZapisy (testowane). Wczytuje się przy wejściu w część i „Odśwież”.
     Nagłówek karty to „Lista zapisów”, nie drugi raz „Odrzucone zapisy” (właściciel 14.12: na telefonie tytuł był dwa razy —
     nad częścią i w karcie; wzór: część „Logowania” → karta „Dziennik logowań”). */
  let odrzuconeOdp = null, bladOdrzuconych = '';
  function rysujOdrzuconeZapisy(el) {
    if (el.querySelector('[data-karta="odrzucone-zapisy"]')) return;
    el.innerHTML = `<section class="admin-linia admin-karta" data-karta="odrzucone-zapisy">
        <h3>Lista zapisów</h3>
        <p class="slaby" id="odrzucone-zapisy-opis">Wczytuję…</p>
        <div id="odrzucone-zapisy-lista" class="lista"></div>
        <div class="przyciski"><button type="button" class="maly" data-akcja="odswiez-odrzucone">Odśwież</button></div>
      </section>`;
    el.querySelector('[data-akcja="odswiez-odrzucone"]').addEventListener('click', wczytajOdrzuconeZapisy);
    wczytajOdrzuconeZapisy();
  }
  async function wczytajOdrzuconeZapisy() {
    try { odrzuconeOdp = await hala.zapytaj('GET', '/api/v1/panel/zapisy-odrzucone?limit=200'); bladOdrzuconych = ''; }
    catch (e) { bladOdrzuconych = P.komunikatBledu(e); }
    const lista = $('odrzucone-zapisy-lista');
    if (!lista || czesc !== 'odrzucone') return;
    if (bladOdrzuconych) { $('odrzucone-zapisy-opis').textContent = bladOdrzuconych; lista.innerHTML = ''; return; }
    const w = W.odrzuconeZapisy(odrzuconeOdp, P.nazwaTypu);
    $('odrzucone-zapisy-opis').textContent = w.niedostepne ? 'Lista jest chwilowo niedostępna na serwerze.' : w.opis;
    lista.innerHTML = w.pusto ? '<p class="pusto">Brak odrzuconych zapisów.</p>' : w.wiersze.map(z => `
      <article class="admin-osoba">
        <div class="opis">
          <div><b>${esc(z.osoba)}</b> <span class="slaby">${esc(z.kiedy)} · ${esc(z.aplikacja)}</span></div>
          <div class="szczegoly"><span>${esc(z.rodzaj)}</span>${z.powod ? `<span class="slaby">${esc(z.powod)}</span>` : ''}</div>
        </div>
      </article>`).join('');
  }

  function rysujKody(el) {
    if (el.querySelector('[data-karta="kody"]')) return;
    el.innerHTML = `<section class="admin-linia admin-karta" data-karta="kody">
        <h3>Wszystkie kody w jednym oknie</h3>
        <p class="slaby">Każdy kod drukujesz osobno albo wszystkie z kategorii naraz. To samo okno co przy maszynach i osobach.</p>
        <div class="przyciski"><button type="button" class="glowny" data-akcja="otworz-kody">Otwórz kody QR</button></div>
      </section>`;
  }

  // ------------------------------------------------------------ pliki (16.12)

  /* Właściciel 16.12 (odłożone z 10.12, „eksport i wczytywanie z Excela tam, gdzie ma sens”): Pracownicy i Maszyny do pliku (Excel,
     PDF, CSV — wspólne GKPliki, ten sam wzór „Pobierz” co Statystyki i RCP) i maszyny z pliku. Pobierają te same role co zestawienia
     (HalaEksport.dlaRol: Kierownik zakładu, Menedżer, Prezes — decyzja 11.12: kierownicy działów nic nie pobierają). Plik to lista,
     którą widać (szukaj, dział, „Pokaż wyłączone”), bez haseł i PIN-ów. */
  const mozePobierac = () => !!(window.GKPliki && window.HalaEksport && hala.pracownik
    && HalaEksport.dlaRol(hala.pracownik.role || []).length > 0);
  const menuPobierz = co => (mozePobierac()
    ? `<span class="admin-pobierz" data-pobierz="${co}">${GKPliki.menu({ grupy: [{ co, formaty: ['xlsx', 'pdf', 'csv'] }], klasa: 'do-prawej' })}</span>` : '');
  const dzienPliku = () => (window.PanelPliki ? PanelPliki.dzienZakladu(hala.teraz()) : new Date().toISOString().slice(0, 10));
  function dokumentListy(co) {
    if (co === 'maszyny') return W.maszynyDoPliku(hala.slowniki || {});
    const wszyscy = W.pracownicyAdmin({ lista, szukaj, nieaktywni, stale: hala.kontrakt && hala.kontrakt.stale, slowniki: hala.slowniki });
    const dz = (W.chipyDzialowPracownikow(wszyscy, dzialPracownikow()).find(c => c.wybrany) || {}).kod || '';
    return W.pracownicyDoPliku(W.filtrDzialu(wszyscy, dz));
  }
  function podepnijPobieranie(el) {
    const m = el.querySelector('[data-pobierz]');
    if (!m) return;
    GKPliki.podepnij(m, async w => {
      try {
        const r = await GKPliki.zapisz(w.format, dokumentListy(w.co), `gk-${w.co}-${dzienPliku()}`);
        if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok');
      } catch (e) { P.komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
    });
  }

  /* Wczytanie maszyn: plik → arkusz → kolumny (zgadnięte z nagłówków, do poprawienia) → podgląd W.maszynyZPliku (Doda się / Pominięte, już
     są / Złe wiersze) → „Dodaj N” = te same zapisy slownik.zapisany co okno „Nowa maszyna”, po jednym (hub sprawdza każdy jak dotąd). */
  const wcz = { plik: null, arkusz: 0, naglowek: 0, mapa: {}, wynik: null, brak: [] };
  function przeliczWczytywanie() {
    const a = wcz.plik && wcz.plik.arkusze[wcz.arkusz];
    wcz.brak = W.POLA_MASZYN_PLIKU.filter(p => p.wymagane && !(wcz.mapa[p.klucz] >= 0)).map(p => p.napis);
    wcz.wynik = a && !wcz.brak.length ? W.maszynyZPliku(a.wiersze, wcz.naglowek, wcz.mapa, hala.slowniki || {}) : null;
  }
  function ustawArkusz(i) {
    wcz.arkusz = i;
    const a = wcz.plik.arkusze[i];
    wcz.naglowek = Math.max(0, GKPliki.wierszNaglowka(a.wiersze, W.POLA_MASZYN_PLIKU));
    wcz.mapa = GKPliki.dopasujKolumny(a.wiersze[wcz.naglowek] || [], W.POLA_MASZYN_PLIKU);
    przeliczWczytywanie();
  }
  function otworzWczytywanie() {
    Object.assign(wcz, { plik: null, arkusz: 0, naglowek: 0, mapa: {}, wynik: null, brak: [] });
    rysujWczytywanie();
    $('okno-wczytaj-maszyny').showModal();
  }
  function rysujWczytywanie() {
    const el = $('wczytaj-maszyny-tresc'), p = wcz.plik, w = wcz.wynik;
    const a = p && p.arkusze[wcz.arkusz];
    const nag = a ? (a.wiersze[wcz.naglowek] || []) : [];
    const kolumny = wyb => '<option value="-1">— brak —</option>' + nag.map((h, i) =>
      `<option value="${i}" ${i === wyb ? 'selected' : ''}>${esc(String(h === null || h === undefined || h === '' ? `kolumna ${i + 1}` : h))}</option>`).join('');
    const lista = (x, f) => x.slice(0, 50).map(f).join('') + (x.length > 50 ? `<li class="slaby">i jeszcze ${x.length - 50}…</li>` : '');
    el.innerHTML = `
      <p class="slaby">Plik Excela (.xlsx) albo CSV z kolumnami Nazwa i Kod (Rodzaj i Typ nieobowiązkowe). Najprościej: „Pobierz → Excel”, dopisz
        wiersze i wczytaj. Dodadzą się tylko nowe kody — istniejących maszyn nic nie zmieni ani nie usunie.</p>
      ${p ? `<p class="wcz-plik">Wczytano: <b>${esc(p.nazwa)}</b>${p.arkusze.length > 1 ? ` · arkusz <select id="wcz-arkusz" aria-label="Arkusz">${p.arkusze.map((x, i) =>
        `<option value="${i}" ${i === wcz.arkusz ? 'selected' : ''}>${esc(x.nazwa)}</option>`).join('')}</select>` : ''}
        <button type="button" class="maly" id="wcz-inny">Wybierz inny plik</button></p>` : ''}
      <label ${p ? 'hidden' : ''}>Plik<input type="file" id="wcz-plik" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      ${p ? `<div class="dwie">${W.POLA_MASZYN_PLIKU.map(f => `<label>${esc(f.napis)}${f.wymagane ? ' *' : ''}<select data-wcz-pole="${f.klucz}">${kolumny(wcz.mapa[f.klucz])}</select></label>`).join('')}</div>` : ''}
      ${p && wcz.brak.length ? `<p class="blad" role="alert">Wskaż kolumnę: ${esc(wcz.brak.join(', '))}.</p>` : ''}
      ${w ? `<p><b>Doda się: ${w.nowe.length}</b> · pominięte, już są: ${w.juz.length} · złe wiersze: ${w.bledy.length}</p>
        ${w.nowe.length ? `<details open><summary>Doda się: ${w.nowe.length}</summary><ul class="wcz-lista">${lista(w.nowe, x =>
          `<li>wiersz ${x.nr}: <b>${esc(x.nazwa)}</b> · ${esc(x.klucz)} · ${esc(x.rodzaj)}${x.wartosc.typ ? ` · typ: ${esc(x.wartosc.typ)}` : ''}</li>`)}</ul></details>` : ''}
        ${w.juz.length ? `<details><summary>Pominięte, bo ten kod już jest: ${w.juz.length}</summary><ul class="wcz-lista">${lista(w.juz, x =>
          `<li>wiersz ${x.nr}: ${esc(x.kod)}${x.nazwa ? ` · ${esc(x.nazwa)}` : ''}</li>`)}</ul></details>` : ''}
        ${w.bledy.length ? `<details open><summary>Złe wiersze — nie dodadzą się: ${w.bledy.length}</summary><ul class="wcz-lista">${lista(w.bledy, x =>
          `<li>wiersz ${x.nr}${x.kod ? ` (${esc(x.kod)})` : ''}: ${esc(x.powod)}</li>`)}</ul></details>` : ''}` : ''}`;
    const dodaj = $('wczytaj-maszyny-dodaj');
    dodaj.disabled = !(w && w.nowe.length);
    dodaj.textContent = w && w.nowe.length ? `Dodaj ${w.nowe.length}` : 'Dodaj';
    const inny = el.querySelector('#wcz-inny');
    if (inny) inny.onclick = () => el.querySelector('#wcz-plik').click();
    el.querySelector('#wcz-plik').onchange = async ev => {
      const plik = ev.target.files && ev.target.files[0];
      if (!plik) return;
      try { wcz.plik = await GKPliki.czytajPlik(plik); } catch (e) { P.komunikat((e && e.message) || 'Nie udało się przeczytać pliku.', 'blad'); return; }
      if (!wcz.plik.arkusze.some(x => x.wiersze.length)) { wcz.plik = null; P.komunikat('Plik jest pusty.', 'blad'); return; }
      ustawArkusz(Math.max(0, wcz.plik.arkusze.findIndex(x => x.wiersze.length)));
      rysujWczytywanie();
    };
    const ark = el.querySelector('#wcz-arkusz');
    if (ark) ark.onchange = () => { ustawArkusz(Number(ark.value)); rysujWczytywanie(); };
    el.querySelectorAll('[data-wcz-pole]').forEach(s => s.onchange = () => { wcz.mapa[s.dataset.wczPole] = Number(s.value); przeliczWczytywanie(); rysujWczytywanie(); });
  }
  async function dodajZPliku() {
    przeliczWczytywanie();                 // świeży słownik: ktoś mógł w tym czasie dodać maszynę
    const w = wcz.wynik;
    if (!w || !w.nowe.length) { rysujWczytywanie(); return; }
    const b = $('wczytaj-maszyny-dodaj');
    b.disabled = true;
    let ile = 0;
    try {
      if (w.nowaLinia) await hala.zapisz('slownik.zapisany', `linie/${w.nowaLinia.klucz}`, { slownik: 'linie', klucz: w.nowaLinia.klucz, wartosc: w.nowaLinia.wartosc });
      for (const x of w.nowe) {
        await hala.zapisz('slownik.zapisany', `maszyny/${x.klucz}`, { slownik: 'maszyny', klucz: x.klucz, wartosc: x.wartosc });
        ile++;
      }
      $('okno-wczytaj-maszyny').close();
      P.komunikat(`Dodano z pliku: ${ile}${w.juz.length ? `, pominięte (już były): ${w.juz.length}` : ''}`, 'ok');
    } catch (e) {
      P.komunikat(`Dodano ${ile} z ${w.nowe.length}. ${P.komunikatBledu(e)}`, 'blad');
      przeliczWczytywanie();
      rysujWczytywanie();
    }
  }
  $('wczytaj-maszyny-dodaj').addEventListener('click', dodajZPliku);
  $('okno-wczytaj-maszyny').querySelector('[data-zamknij]').addEventListener('click', () => $('okno-wczytaj-maszyny').close());

  // ------------------------------------------------------------ pracownicy

  /* D49: zdanie nad listą dla zarządzającego — kogo widzi i czego nie może (usunąć, wpisać hasła). */
  function rysujZespol(admin) {
    const el = $('admin-zespol');
    const tekst = admin || !zakres ? '' : HalaZespol.opisZespolu(zakres, hala.kontrakt && hala.kontrakt.stale, hala.slowniki);
    el.hidden = !tekst;
    if (el.textContent !== tekst) el.textContent = tekst;
  }

  function rysujPracownikow(el) {
    if (lista === null) { el.innerHTML = `<p class="pusto">${esc(bladListy || 'Wczytuję…')}</p>`; if (W.wczytacPonownie(bladListy, bladListyCzas, Date.now())) wczytajPracownikow(); return; }
    // Pole wyszukiwania rysujemy tylko raz — przerysowanie co 20 s nie może zabierać kursora w trakcie pisania.
    if (!el.querySelector('#admin-szukaj')) {
      el.innerHTML = `
        <div class="admin-pasek">
          <input id="admin-szukaj" type="search" placeholder="Szukaj osoby (imię, login)" aria-label="Szukaj osoby: imię, nazwisko albo login" value="${esc(szukaj)}">
          <label class="zaznacz"><input type="checkbox" id="admin-nieaktywni" ${nieaktywni ? 'checked' : ''}> Pokaż wyłączone</label>
          <span class="admin-pasek-akcje">
          <button type="button" data-akcja="identyfikatory" id="admin-identyfikatory" title="Kody QR do logowania skanem (GK Produkcja, Utrzymanie Ruchu, Kontrola Jakości)">Drukuj identyfikatory</button>
          ${menuPobierz('pracownicy')}
          <button type="button" class="glowny" id="admin-dodaj">+ Dodaj osobę</button></span>
        </div>
        <div class="chipy" id="admin-dzialy" role="group" aria-label="Dział"></div>
        <div id="admin-lista" class="lista admin-karta admin-karta-lista"></div>`;
      podepnijPobieranie(el);
    }
    // Linie osoby nazwami — przy jednej linii (D51) bez nich: „Hala” przy każdym liderze to szum.
    const wszyscy = W.pracownicyAdmin({ lista, szukaj, nieaktywni, stale: hala.kontrakt && hala.kontrakt.stale, slowniki: hala.slowniki });
    // Czytelność 2 (pkt 4): chipy działów z liczbami; wybór pamiętany na osobę (hala.panel.pracownicy.<id>), jak filtry Zleceń.
    const chipyDz = W.chipyDzialowPracownikow(wszyscy, dzialPracownikow());
    const dzial = (chipyDz.find(c => c.wybrany) || {}).kod || '';
    const htmlDz = chipyDz.length > 2 ? chipyDz.map(c => `<button type="button" class="chip" data-dzial="${esc(c.kod)}" aria-pressed="${c.wybrany}">${esc(c.nazwa)} · ${c.ile}</button>`).join('') : '';
    const elDz = $('admin-dzialy');
    if (elDz.dataset.odcisk !== htmlDz) { elDz.dataset.odcisk = htmlDz; elDz.innerHTML = htmlDz; elDz.hidden = !htmlDz; }
    const wiersze = W.filtrDzialu(wszyscy, dzial);
    // Identyfikator QR (HALA:P) ma sens tylko dla osób logujących się w Liderze, UR albo KJ — tam jest „Zeskanuj identyfikator”.
    const zeSkanem = new Set(window.PanelEtykiety.identyfikatory(wiersze, hala.kontrakt).map(p => p.kod));
    $('admin-identyfikatory').disabled = !zeSkanem.size;
    $('admin-lista').innerHTML = wiersze.map(p => `
      <article class="admin-osoba ${p.aktywny === false ? 'wylaczona' : ''} ${p.zablokowany ? 'zablokowana' : ''}" data-id="${esc(p.id)}">
        <div class="opis">
          <div><b>${esc(p.nazwa)}</b> <span class="slaby">${esc(p.id)}</span></div>
          <div class="szczegoly">
            ${p.roleNazwy.map((r, i) => `<span class="znacznik neutral"${p.rolePelne[i] !== r ? ` title="${esc(p.rolePelne[i])}"` : ''}>${esc(r)}</span>`).join('')}
            ${p.linieNazwy.map(l => `<span>${esc(l)}</span>`).join('')}
            ${p.ma_karte ? `<span class="slaby" title="Karta do logowania w aplikacjach hali (to nie brelok RCP)">karta logowania ${P.ik('haczyk', 14)}</span>` : ''}${W.stanHasla(p).znacznik ? `<span class="${W.stanHasla(p).klasa}">${esc(W.stanHasla(p).znacznik)}</span>` : ''}
            ${p.telefon ? `<span class="slaby">${P.ik('telefon-sluchawka', 14)}${esc(p.telefon)}</span>` : ''}
            ${p.aktywny === false ? '<span class="znacznik neutral">Wyłączone</span>' : ''}
            ${p.zablokowany ? `<span class="znacznik alarm">${p.blokada_internet && p.blokada_internet.rodzaj === 'konto'
              ? 'Zablokowane z internetu' : 'Zablokowane po złych hasłach'}</span>` : ''}
          </div>
        </div>
        <div class="akcje">
          ${p.zablokowany ? '<button type="button" class="maly" data-akcja="odblokuj">Odblokuj</button>' : ''}
          ${zeSkanem.has(p.id) ? `<button type="button" class="maly" data-akcja="identyfikator" title="Drukuj identyfikator QR">${P.ik('drukuj')}Identyfikator</button>` : ''}
          ${uprawnienia(lista.find(x => x.id === p.id)).resetKonta ? '<button type="button" class="maly" data-akcja="resetuj-konto" title="Hasło startowe haslo123 — osoba ustawi nowe przy logowaniu">Resetuj hasło</button>' : ''}
          <button type="button" class="maly" data-akcja="edytuj">Zmień</button>
        </div>
      </article>`).join('') || '<p class="pusto">Nikogo nie znaleziono.</p>';
  }

  /* 15.12: błąd w oknie osoby stał pod przyklejonym paskiem Anuluj/Zapisz (niewidoczny bez przewinięcia) — pokazujemy go i przewijamy
     okno tak, żeby stał nad paskiem (margines przewinięcia = zmierzona wysokość paska, bez liczby na sztywno). */
  function pokazBladOkna(blad, tekst) {
    blad.textContent = tekst;
    blad.hidden = false;
    const pasek = blad.parentElement && blad.parentElement.querySelector(':scope > .przyciski');
    blad.style.scrollMarginBottom = pasek ? `${pasek.offsetHeight}px` : '';
    try { blad.scrollIntoView({ block: 'nearest' }); } catch (e) { /* stara przeglądarka */ }
  }
  const fp = $('formularz-osoby');
  let edytowany = null;

  function otworzOsobe(osoba) {
    edytowany = osoba;
    fp.reset();
    $('t-okno-osoby').textContent = osoba ? osoba.nazwa : 'Nowa osoba';
    fp.nazwa.value = osoba ? osoba.nazwa : '';
    // Role w grupach: hala oraz GK Trasy / GK Flota (D32) — jedno konto osoby we wszystkich aplikacjach GK.
    const u = uprawnienia(osoba);
    // D92: wycofanej funkcji (marketing) nie ma do wyboru — zostaje widoczna tylko osobie, która ją już ma.
    // K-P14 (wybór właściciela 2026-12-07): nad polami ról stał ośmioliniowy szary opis hierarchii. Jest jedno zdanie z odsyłaczem
    // „Kto jest kim” (okno z opisami ról — role.js; formularz osoby zostaje otwarty pod spodem), a opis grupy czeka pod jej polami
    // w zwiniętym „Jak to działa” — ten sam tekst z kontraktu, o jedno dotknięcie dalej.
    const grupy = W.grupyRol(hala.kontrakt && hala.kontrakt.stale, u.role, osoba ? osoba.role : []);
    $('osoba-role').innerHTML = (grupy.some(g => g.opis) ? `<p class="slaby konto-drobne opis-rol">Zaznacz funkcję osoby w każdej aplikacji, w której pracuje.
      <button type="button" class="odsylacz" data-akcja="kto-jest-kim">Kto jest kim</button></p>` : '') + grupy.map(g => `
      <fieldset><legend>${esc(g.nazwa)}</legend>
        ${polaRolWDzialach(g.role, r =>
          `<label class="zaznacz"${r.pelna && r.pelna !== r.nazwa ? ` title="${esc(r.pelna)}"` : ''}><input type="checkbox" name="role" value="${esc(r.kod)}" ${(osoba ? osoba.role.includes(r.kod) : (u.role || []).length === 1) ? 'checked' : ''}> ${esc(r.nazwa)}</label>`)}
        ${g.opis ? `<details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary><p class="slaby konto-drobne">${esc(g.opis)}</p></details>` : ''}
      </fieldset>`).join('');
    P.pokazPolaLinii(fp);
    // D49: mistrz z liniami przypisuje tylko swoje (hub sprawdza to samo).
    const linie = Object.entries((hala.slowniki && hala.slowniki.linie) || {}).filter(([kod]) => !u.linie || u.linie.includes(kod));
    $('osoba-linie').innerHTML = linie.map(([kod, l]) =>
      `<label class="zaznacz"><input type="checkbox" name="linie" value="${esc(kod)}" ${osoba && (osoba.linie || []).includes(kod) ? 'checked' : ''}> ${esc((l && l.nazwa) || kod)}</label>`).join('')
      || '<span class="slaby">Brak linii do wyboru</span>';   // D51: linii w Panelu się nie zakłada — „Najpierw dodaj” nie miało gdzie
    fp.telefon.value = (osoba && osoba.telefon) || '';
    $('osoba-loginy').textContent = osoba && (osoba.loginy || []).length
      ? `Stare loginy z programów (też logują): ${osoba.loginy.join(', ')}` : '';
    polePinu();
    $('osoba-usun-karte').hidden = !(u.karta && osoba && osoba.ma_karte);
    $('osoba-karta-pole').hidden = !u.karta;
    fp.aktywny.checked = !osoba || osoba.aktywny !== false;
    fp.jedna_zmiana.checked = !!(osoba && osoba.jedna_zmiana);
    fp.querySelector('.blad').hidden = true;
    // D43: działania na koncie istniejącej osoby (hasło startowe, wyloguj wszędzie, usuń) — nie dla siebie samego.
    $('osoba-konto').hidden = !osoba;
    if (osoba) {
      $('osoba-stan-hasla').textContent = W.stanHasla(osoba).opis;
      $('osoba-usun').hidden = !u.usun;
      $('osoba-wyloguj').hidden = !u.wyloguj;
    }
    $('okno-osoby').showModal();
    fp.nazwa.focus();
  }

  /* Pola ról w działach (właściciel 2026-12-09: „Grupy działów”): Zarząd, Produkcja, Utrzymanie Ruchu, Kontrola Jakości, Magazyn, Inne —
     w każdym najpierw kierownik, potem pracownik (W.roleWDzialach, ta sama kolejność co kolumny w „Role i uprawnienia”). Grupa, w której
     wszystko wpada do jednego działu (Panel Zarządczy SP, GK Flota), zostaje jednym rzędem pól bez nagłówków. Nazwy i kody ról bez zmian. */
  function polaRolWDzialach(role, pole) {
    const dzialy = W.roleWDzialach(role);
    if (dzialy.length < 2) return `<div class="zaznaczenia">${role.map(pole).join('')}</div>`;
    return dzialy.map(d => `<div class="dzial-rol"><div class="dzial-rol-nazwa">${esc(d.nazwa)}</div><div class="zaznaczenia">${d.role.map(pole).join('')}</div></div>`).join('');
  }

  /* D43: człowiek — hasło startowe (nowa osoba; pole zostaje do „Resetuj hasło”); konto samego ekranu — jedno hasło
     (od 2026-11-26 hasło min. 8 znaków zamiast PIN-u 4–8 cyfr; pole ma dalej nazwę „pin”). Pola i podpisy idą za rolami. */
  function polePinu() {
    const role = [...fp.querySelectorAll('input[name="role"]:checked')].map(x => x.value);
    const ekran = role.length === 1 && role[0] === 'ekran';
    // D34 (2026-10-07): mistrz w GK Produkcja widzi tylko zaznaczone linie — podpowiedź przy liniach, gdy ma tę rolę.
    $('osoba-linie-mistrz').hidden = !role.includes('mistrz');
    // Pole „Hasło ekranu” tylko dla konta ekranu (monitor) — człowiekowi administrator hasła nie wpisuje (poza startowym).
    const u = uprawnienia(edytowany);
    $('osoba-pin-pole').hidden = !ekran || !u.pin;
    if (!ekran) fp.pin.value = '';
    $('osoba-pin-etykieta').textContent = 'Hasło ekranu (min. 8 znaków)';
    fp.pin.maxLength = 128;
    fp.pin.placeholder = edytowany ? 'zostaw puste — bez zmian' : 'min. 8 znaków';
    // D49: zarządzający zespołem nie wpisuje hasła startowego — nowa osoba dostaje zawsze haslo123.
    $('osoba-haslo').hidden = ekran || !u.haslo;
    $('osoba-sekrety').hidden = $('osoba-haslo').hidden && $('osoba-pin-pole').hidden;   // pusty rząd nie robi przerwy
    if (!u.haslo) fp.haslo.value = '';
    $('osoba-reset').hidden = ekran || !u.resetHasla;
    $('osoba-o-hasle').textContent = ekran ? 'Konto ekranu (monitor w biurze) ma jedno hasło — wpisuje je Menedżer tutaj.'
      : edytowany ? 'Hasło zmienia sama osoba (Ustawienia → Moje konto → Zmień hasło). Zapomniane — „Resetuj hasło” niżej albo na liście.'
        : u.haslo ? 'Puste hasło startowe = haslo123. Przy pierwszym logowaniu osoba ustawi własne hasło (raz na 16 godzin na urządzeniu).'
          : 'Hasło startowe: haslo123. Przy pierwszym logowaniu osoba ustawi własne hasło (raz na 16 godzin na urządzeniu).';
  }
  $('osoba-role').addEventListener('change', polePinu);
  $('osoba-role').addEventListener('click', ev => { if (ev.target.closest('[data-akcja="kto-jest-kim"]') && P.widoki.role) P.widoki.role.ktoJestKim(); });

  /* „Resetuj hasło” w oknie osoby (D43 §3a, D96-reset): haslo123 albo wpisane w polu „Hasło startowe”, sesje i zaufanie urządzeń
     zakończone, blokada zdjęta. Osoba przy następnym logowaniu wpisze hasło startowe i ustawi nowe (od 2026-11-26 bez PIN-u). */
  $('osoba-reset').addEventListener('click', async () => {
    const o = edytowany;
    if (!o) return;
    const wlasne = uprawnienia(o).haslo ? fp.haslo.value.trim() : '';
    const w = W.pracownikZFormularza({ nazwa: o.nazwa, role: o.role, linie: o.linie, aktywny: o.aktywny !== false, telefon: o.telefon,
                                       haslo: wlasne, haslo_startowe: true }, o, lista);
    const blad = fp.querySelector('.blad');
    if (w.bledy.length) { pokazBladOkna(blad, w.bledy.join(' ')); return; }
    if (!(await P.potwierdz('Zresetować hasło?', `${o.nazwa} dostanie hasło ${wlasne ? 'wpisane w polu „Hasło startowe”' : '„haslo123”'}. `
          + 'Urządzenia zostaną wylogowane, a blokada logowania w systemie zdjęta. Przy logowaniu ustawi nowe hasło.', 'Resetuj hasło'))) return;
    try {
      await hala.admin('POST', '/api/v1/admin/pracownik', w.dane);
      $('okno-osoby').close();
      P.komunikat(`${o.nazwa}: hasło startowe ${wlasne ? 'ustawione' : '„haslo123”'} — przy logowaniu ustawi nowe hasło.`, 'ok');
      await wczytajPracownikow();
    } catch (e) { pokazBladOkna(blad, P.komunikatBledu(e)); }
  });

  /* „Resetuj hasło” w wierszu listy (właściciel 2026-11-23, D96-reset): hasło startowe jednym zapisem w hubie (resetuj-konto) —
     najprostsza droga dla kierownika, gdy ktoś zapomniał hasła. Od 2026-11-26 bez PIN-u 1234 (PIN-ów nie ma). */
  async function resetujKonto(o) {
    if (!o || !(await P.potwierdz('Zresetować hasło?', `${o.nazwa} dostanie hasło „haslo123”, wszystkie urządzenia `
          + 'zostaną wylogowane, a blokada logowania w systemie zdjęta. Przy logowaniu ustawi nowe hasło.', 'Resetuj hasło'))) return;
    try {
      await hala.admin('POST', '/api/v1/admin/resetuj-konto', { pracownik: o.id });
      P.komunikat(`${o.nazwa}: hasło „haslo123” — przy logowaniu ustawi nowe.`, 'ok');
      await wczytajPracownikow();
    } catch (e) { P.komunikat(P.komunikatBledu(e), 'blad'); }
  }

  /* „Wyloguj wszędzie” (D43 §2): wszystkie sesje i zaufanie urządzeń tej osoby — następne logowanie wszędzie hasłem. */
  $('osoba-wyloguj').addEventListener('click', async () => {
    const o = edytowany;
    // Zdania bez rodzaju osoby (imię i nazwisko bywa męskie i żeńskie — przegląd 2026-10-12): mówimy o koncie.
    if (!o || !(await P.potwierdz('Wylogować wszędzie?', `Konto ${o.nazwa} zostanie wylogowane we wszystkich aplikacjach i na wszystkich `
          + 'urządzeniach. Następne logowanie — hasłem.', 'Wyloguj wszędzie'))) return;
    try {
      await hala.admin('POST', '/api/v1/admin/wyloguj-wszedzie', { pracownik: o.id });
      P.komunikat(`${o.nazwa} — wylogowano wszędzie.`, 'ok');
    } catch (e) { const blad = fp.querySelector('.blad'); pokazBladOkna(blad, P.komunikatBledu(e)); }
  });

  /* „Usuń osobę” (D43 §3b): potwierdzenie wpisaniem imienia i nazwiska. Historia zdarzeń zostaje (z „(usunięty)”),
     sesje, urządzenia i powiadomienia przepadają, GK Trasy i GK Flota wyłączą jej konto. */
  const fu = $('formularz-usun-osobe');
  $('osoba-usun').addEventListener('click', async () => {
    const o = edytowany;
    if (!o) return;
    // Etap 3: osoba zleca zlecenia stałe — po usunięciu hub przestanie je zlecać (jak po wyłączeniu).
    const ostrz = W.ostrzezenieAutora(hala.slowniki, o, Object.assign({}, o, { aktywny: false }),
                                      ((hala.kontrakt.zdarzenia['zlecenie.utworzone'] || {}).role) || []);
    $('usun-osobe-tresc').textContent = `${o.nazwa} zniknie z list, logowania i programów GK Strefa Płyt i GK Flota. Historia `
      + `(awarie, zadania, raporty) zostaje z dopiskiem „(usunięty)”. Tego nie da się cofnąć — tę samą osobę można później `
      + `założyć od nowa.${ostrz ? ' ' + ostrz : ''}`;
    fu.reset();
    fu.querySelector('.blad').hidden = true;
    $('okno-osoby').close();
    $('okno-usun-osobe').showModal();
    fu.nazwa.focus();
  });
  fu.addEventListener('submit', async ev => {
    ev.preventDefault();
    const o = edytowany;
    const blad = fu.querySelector('.blad');
    if (!o) return;
    if (W.loginZNazwy(fu.nazwa.value) !== W.loginZNazwy(o.nazwa)) {
      pokazBladOkna(blad, `Wpisz „${o.nazwa}”, żeby potwierdzić.`); return;
    }
    try {
      await hala.admin('POST', '/api/v1/admin/usun-pracownika', { pracownik: o.id, nazwa: fu.nazwa.value });
      $('okno-usun-osobe').close();
      P.komunikat(`${o.nazwa} — usunięto. Historia zostaje.`, 'ok');
      edytowany = null;
      await wczytajPracownikow();
    } catch (e) { pokazBladOkna(blad, P.komunikatBledu(e)); }
  });
  $('okno-usun-osobe').querySelector('[data-zamknij]').addEventListener('click', () => $('okno-usun-osobe').close());

  fp.addEventListener('submit', async ev => {
    ev.preventDefault();
    const wybrane = n => [...fp.querySelectorAll(`input[name="${n}"]:checked`)].map(x => x.value);
    const u = uprawnienia(edytowany);
    // Hasło z pola idzie przy zapisie tylko dla nowej osoby — u istniejącej wysyła je „Resetuj tylko hasło”.
    // D49: zarządzający zespołem nie wysyła hasła ani karty (pola są ukryte; hub odrzuciłby je 403). Pole „pin” to hasło ekranu.
    const w = W.pracownikZFormularza({ nazwa: fp.nazwa.value, role: wybrane('role'), linie: wybrane('linie'),
                                       pin: u.pin ? fp.pin.value : '', haslo: edytowany || !u.haslo ? '' : fp.haslo.value,
                                       karta: u.karta ? fp.karta.value : '', usun_karte: u.karta && fp.usun_karte.checked,
                                       aktywny: fp.aktywny.checked, telefon: fp.telefon.value,
                                       jedna_zmiana: fp.jedna_zmiana.checked }, edytowany, lista);
    const blad = fp.querySelector('.blad');
    if (w.bledy.length) { pokazBladOkna(blad, w.bledy.join(' ')); return; }
    // D49: zarządzający widzi tylko swój zespół, więc login techniczny z imienia mógłby trafić na osobę spoza listy
    // (hub uznałby to za zmianę cudzej osoby) — nowej osobie id nadaje hub („p-…”).
    if (!u.admin && !edytowany) delete w.dane.id;
    // Własna rola administratora (D35): po zapisie Administracja znika z menu — pytamy, zanim to się stanie.
    // Ostatniego administratora hub i tak nie odda (409); tu chodzi o pomyłkę przy własnym koncie.
    const ja = hala.pracownik && edytowany && edytowany.id === hala.pracownik.id;
    if (ja && edytowany.role.includes('admin') && (!w.dane.role.includes('admin') || w.dane.aktywny === false)
        && !(await P.potwierdz(w.dane.aktywny === false ? 'Wyłączyć własne konto?' : 'Odebrać sobie funkcję Menedżer?',
          'Po zapisie stracisz dostęp do części Ustawień tylko dla Menedżera (konta, hasła, serwer). Wróci tylko, gdy nada go inny Menedżer.',
          w.dane.aktywny === false ? 'Wyłącz' : 'Odbierz'))) return;
    // Etap 3: osoba zleca zlecenia stałe — po wyłączeniu (albo bez roli kierownika) hub przestanie je zlecać.
    const ostrz = W.ostrzezenieAutora(hala.slowniki, edytowany, w.dane, ((hala.kontrakt.zdarzenia['zlecenie.utworzone'] || {}).role) || []);
    if (ostrz && !(await P.potwierdz('Zapisane zadania tej osoby', ostrz, 'Zapisz mimo to'))) return;
    try {
      await hala.admin('POST', '/api/v1/admin/pracownik', w.dane);
      $('okno-osoby').close();
      await wczytajPracownikow();
    } catch (e) { pokazBladOkna(blad, P.komunikatBledu(e)); }
  });

  // ------------------------------------------------------------ maszyny

  /* 2026-10-12 (właściciel): w Panelu wyznacza się tylko maszyny — bez linii i stanowisk. Maszyny stoją na jednej
     linii-hali (W.liniaDomyslna, zakładana z pierwszą maszyną), bo Lider, UR i obchody dalej liczą na linii.
     Linia przy maszynie pokazuje się tylko przy starszych danych z kilkoma liniami (W.wieleLinii). */
  /* UI etap 2: etykiety QR drukuje przycisk nad listą maszyn (dawny osobny chip). Szkielet rysujemy raz — przerysowanie
     co 20 s nie może kasować zaznaczeń w opcjach druku ani migać listą; listę podmieniamy tylko, gdy się zmieniła. */
  let etykietyOtwarte = false;
  function rysujMaszyny(el) {
    const sl = hala.slowniki || {};
    const linie = sl.linie || {}, wiele = W.wieleLinii(sl);
    const maszyny = W.maszynyAdmin(sl, szukajMaszyn, rodzajMaszyn);
    if (!el.querySelector('#lista-maszyn')) {
      // Pole „Szukaj” rysujemy raz (przerysowanie co 20 s nie zabiera kursora) — jak przy Pracownikach.
      el.innerHTML = `
        <div class="admin-pasek">
          <input id="admin-szukaj-maszyn" type="search" placeholder="Szukaj" aria-label="Szukaj maszyny albo urządzenia: nazwa, kod albo typ" value="${esc(szukajMaszyn)}">
          <select id="admin-rodzaj-maszyn" aria-label="Rodzaj">${[['', 'Wszystkie rodzaje']].concat(W.RODZAJE_URZADZEN.map(([k, , mn]) => [k, mn]))
            .map(([k, n]) => `<option value="${k}" ${k === rodzajMaszyn ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          <span class="admin-pasek-akcje">
          <button type="button" id="drukuj-etykiety" data-akcja="etykiety" aria-expanded="false">Drukuj etykiety</button>
          <button type="button" data-akcja="wczytaj-maszyny" title="Dodaj wiele maszyn z pliku Excela albo CSV — najpierw zobaczysz, co się doda">Wczytaj z pliku</button>
          ${menuPobierz('maszyny')}
          <button type="button" class="glowny" data-akcja="nowa-maszyna">${esc(NOWE_URZADZENIE[rodzajMaszyn] || NOWE_URZADZENIE.maszyna)}</button></span>
        </div>
        <div id="etykiety-opcje" hidden></div>
        <section class="admin-linia admin-karta admin-karta-lista" id="lista-maszyn"></section>
        <p class="slaby">Kod jest zapisany w kodzie QR na etykiecie — po wydrukowaniu etykiet go nie zmieniaj, bo skan przestanie działać.
          Wózki widłowe i inne urządzenia UR serwisuje jak maszyny (przeglądy, zadania, awarie), ale nie ma ich na liniach w GK Produkcja.</p>`;
      podepnijPobieranie(el);
    }
    const nowy = el.querySelector('[data-akcja="nowa-maszyna"]');
    if (nowy) nowy.textContent = NOWE_URZADZENIE[rodzajMaszyn] || NOWE_URZADZENIE.maszyna;
    // Kod · rodzaj (gdy nie maszyna) · typ (bez powtórzenia „wózek” przy wózku) · linia (przy kilku liniach, gdy jest).
    const opis = (mk, m) => {
      const r = W.rodzajUrzadzenia(m), typ = String(m.typ || '');
      const linia = wiele ? ((linie[m.linia] || {}).nazwa || m.linia || '') : '';
      return [mk, r !== 'maszyna' ? W.nazwaRodzajuUrzadzenia(r) : '', r === 'wozek' && /^w[oó]zek$/i.test(typ) || !typ ? '' : `typ: ${typ}`, linia].filter(Boolean).join(' · ');   // audyt czytelności 2026-12-09: „typ:” mówi, czym jest to słowo
    };
    const lista = maszyny.map(([mk, m]) => `
          <div class="admin-maszyna"><span><b>${esc(m.nazwa)}</b> <span class="slaby">${esc(opis(mk, m))}</span></span>
            <span><button type="button" class="maly" data-akcja="etykieta" data-kod="${esc(mk)}" title="Drukuj etykietę QR tej maszyny">Drukuj etykietę</button>
            <button type="button" class="maly" data-akcja="maszyna" data-kod="${esc(mk)}">Zmień</button>
            <button type="button" class="maly" data-akcja="wycofaj" data-kod="${esc(mk)}">Wycofaj</button></span></div>`).join('')
          || `<p class="pusto">${szukajMaszyn.trim() ? 'Nic nie znaleziono. Sprawdź nazwę albo kod.' : rodzajMaszyn ? `Nie ma jeszcze: ${esc(((W.RODZAJE_URZADZEN.find(x => x[0] === rodzajMaszyn) || [])[2] || '').toLowerCase())}` : 'Nie ma jeszcze maszyn ani urządzeń'}</p>`;
    const el2 = $('lista-maszyn');
    if (el2.dataset.odcisk !== lista) { el2.dataset.odcisk = lista; el2.innerHTML = lista; }
    // Nic do druku (pusty słownik) — przycisk nieczynny, zamiast pustego arkusza.
    const doDruku = window.PanelEtykiety.pozycje(sl, { linie: [], rodzaje: window.PanelEtykiety.rodzajeDoWyboru(sl) }).length;
    $('drukuj-etykiety').disabled = !doDruku;
    const opcje = etykietyOtwarte && window.PanelEtykiety.opcjeDoWyboru(sl);
    $('etykiety-opcje').hidden = !opcje;
    $('drukuj-etykiety').setAttribute('aria-expanded', String(!!opcje));
    if (opcje) rysujEtykiety($('etykiety-opcje'));
  }

  /* „🖨 Drukuj etykiety”: przy jednej linii i samych maszynach nie ma czego wybierać — drukuje od razu (arkusz wszystkich
     maszyn). Przy kilku liniach albo stanowiskach rozwija/zwija dawne opcje druku (linie, co drukować) z ich przyciskiem. */
  async function przyciskEtykiet() {
    if (!window.PanelEtykiety.opcjeDoWyboru(hala.slowniki || {})) { await drukujEtykiety(); return; }
    etykietyOtwarte = !etykietyOtwarte;
    rysuj();
  }

  const fs = $('formularz-pozycji');
  let edytowanaMaszyna = null;   // kod istniejącej maszyny albo null (nowa)
  // Przycisk „+ Nowa …” idzie za filtrem rodzaju — przy „Wózki widłowe” okno otwiera się od razu z wózkiem.
  const NOWE_URZADZENIE = { maszyna: '+ Nowa maszyna', wozek: '+ Nowy wózek', urzadzenie: '+ Nowe urządzenie' };
  const TYTUL_NOWEGO = { maszyna: 'Nowa maszyna', wozek: 'Nowy wózek widłowy', urzadzenie: 'Nowe urządzenie' };

  function tytulOknaMaszyny() {
    const r = fs.rodzaj.value || 'maszyna';
    $('t-okno-pozycji').textContent = edytowanaMaszyna ? `${W.nazwaRodzajuUrzadzenia(r)} ${edytowanaMaszyna}` : TYTUL_NOWEGO[r];
  }

  function otworzMaszyne(kod) {
    edytowanaMaszyna = kod || null;
    const sl = hala.slowniki || {};
    const w = kod ? (sl.maszyny || {})[kod] || {} : {};
    fs.reset();
    fs.rodzaj.innerHTML = W.RODZAJE_URZADZEN.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('');
    fs.rodzaj.value = kod ? W.rodzajUrzadzenia(w) : (rodzajMaszyn || 'maszyna');
    tytulOknaMaszyny();
    fs.kod.value = kod || ''; fs.kod.disabled = !!kod;
    fs.nazwa.value = w.nazwa || '';
    // Linia tylko przy kilku liniach w słowniku; puste pole = maszyna zostaje na swojej (nowa — na linii domyślnej).
    $('pozycja-linia').hidden = !W.wieleLinii(sl);
    fs.linia.innerHTML = Object.entries(sl.linie || {}).map(([k, l]) => `<option value="${esc(k)}">${esc((l && l.nazwa) || k)}</option>`).join('');
    fs.linia.value = w.linia || W.liniaDomyslna(sl);
    fs.typ.value = w.typ || '';
    fs.querySelector('.blad').hidden = true;
    $('okno-pozycji').showModal();
    fs.nazwa.focus();          // nazwa jest pierwsza w oknie (kod z etykiety QR — obok)
  }

  fs.rodzaj.addEventListener('change', tytulOknaMaszyny);

  fs.addEventListener('submit', async ev => {
    ev.preventDefault();
    const sl = hala.slowniki || {};
    const byla = edytowanaMaszyna ? (sl.maszyny || {})[edytowanaMaszyna] || {} : {};
    // Stanowisko (dawny ekran linii) zostaje przy maszynie, jakie było — Panel go już nie pokazuje. Wycofane albo z innej
    // linii (maszyna przeniesiona) odpada samo (stanowiskoZachowane) — nie ma pola, w którym dałoby się je poprawić.
    const w = W.pozycjaZFormularza('maszyny', { kod: fs.kod.value, nazwa: fs.nazwa.value, typ: fs.typ.value, rodzaj: fs.rodzaj.value,
                                               linia: W.wieleLinii(sl) ? fs.linia.value : '', stanowisko: byla.stanowisko || '',
                                               stanowiskoZachowane: true }, sl, edytowanaMaszyna);
    const blad = fs.querySelector('.blad');
    if (w.bledy.length) { blad.textContent = w.bledy.join(' '); blad.hidden = false; return; }
    try {
      if (w.nowaLinia) await hala.zapisz('slownik.zapisany', `linie/${w.nowaLinia.klucz}`, { slownik: 'linie', klucz: w.nowaLinia.klucz, wartosc: w.nowaLinia.wartosc });
      await hala.zapisz('slownik.zapisany', `maszyny/${w.klucz}`, { slownik: 'maszyny', klucz: w.klucz, wartosc: w.wartosc });
      $('okno-pozycji').close();
    } catch (e) { blad.textContent = P.komunikatBledu(e); blad.hidden = false; }
  });

  // ------------------------------------------------------------ ustawienia

  /* UI etap 2 (właściciel 2026-10-12): bez pól „Sesja na telefonie (godziny)” i „Sesja monitora w biurze (dni)” — nikt
     ich nie zmienia, a od D43 o logowaniu i tak decyduje hasło raz na 16 godzin na urządzeniu. Hub trzyma swoje wartości
     (zapisane albo domyślne 14 h / 90 dni) — formularz ich nie wysyła, więc niczego nie nadpisze. */
  const USTAWIENIA = [
    ['prog_zolty_min', 'Kafelek żółknie tyle minut przed terminem pozycji zadania cyklicznego', 30],
    ['alarm_potwierdzenia_min', 'Alarm, gdy lider nie potwierdza naprawy dłużej niż (min)', 30],
    // P3 z tabeli „Domyślne” w DECYZJE — wskazane jako ustawienie, a pola w Panelu nie było (audyt 2026-10-16).
    ['prog_brakow_proc', 'Podpowiedź partii brakowej od tylu % braków w próbie', 5],
  ];

  function rysujUstawienia(el) {
    if (el.querySelector('#formularz-ustawien')) return;           // nie kasujemy tego, co administrator właśnie wpisuje
    const u = (hala.slowniki && hala.slowniki.ustawienia) || {};
    const wart = (k, d) => ((u[k] || {}).wartosc !== undefined ? u[k].wartosc : d);
    // „Sieć zakładu” (adresy IP) jest rzadko ruszana i techniczna, więc stoi po progach — na wierzchu są liczby, które kierownik rozumie.
    el.innerHTML = `
      <form id="formularz-ustawien" class="admin-ustawienia admin-karta" novalidate>
        <h3>Alarmy i sieć zakładu</h3>
        ${USTAWIENIA.map(([k, opis, d]) => `<label>${esc(opis)}<input name="${k}" type="number" min="${W.ZAKRESY_USTAWIEN[k][0]}" max="${W.ZAKRESY_USTAWIEN[k][1]}" value="${esc(wart(k, d))}">
          <span class="blad-pola" data-blad="${k}" hidden></span></label>`).join('')}
        <label>Sieć zakładu (adresy internetu wifi zakładu, po przecinku)
          <input name="siec_zakladu" value="${esc(wart('siec_zakladu', ''))}" placeholder="np. 203.0.113.7">
          <span class="slaby">Złe hasła z tej sieci nie blokują kont z internetu.</span></label>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">${twojAdres ? `Ten komputer łączy się z adresu <b>${esc(twojAdres)}</b> — jeśli jesteś w zakładzie, to jest adres zakładu. ` : ''}Sieci lokalne
            (192.168…, 10…) liczą się zawsze. Najprościej: Ustawienia → Serwer → „Wpisz mój adres”.</p></details>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button class="glowny" type="submit">Zapisz progi</button></div>
      </form>`;
    P.sciezkaWTekstach(el);
    if (lista === null) wczytajPracownikow();      // twoj_adres przychodzi z listą pracowników
    $('formularz-ustawien').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, blad = f.querySelector('p[role=alert]');
      const u2 = (hala.slowniki && hala.slowniki.ustawienia) || {};
      // Etap 3: puste pole albo liczba spoza zakresu huba — błąd przy polu (wcześniej Number('') = 0 szło do huba).
      const w = W.ustawieniaZFormularza(Object.assign({ siec_zakladu: f.siec_zakladu.value },
        Object.fromEntries(USTAWIENIA.map(([k]) => [k, f[k].value]))), u2);
      for (const el of f.querySelectorAll('[data-blad]')) { el.hidden = !w.bledy[el.dataset.blad]; el.textContent = w.bledy[el.dataset.blad] || ''; }
      if (Object.keys(w.bledy).length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = 'Popraw pola zaznaczone na czerwono.'; return; }
      try {
        blad.hidden = false; blad.className = 'slaby'; blad.textContent = 'Zapisuję…';
        // „Zapisane.” dopiero, gdy hub przyjął (Panel.zapiszWHubie) — hub sprawdza zakresy i format sieci zakładu.
        const wynik = W.wynikZapisu(await P.zapiszWHubie(w.zmiany.map(([k, v]) =>
          ['slownik.zapisany', `ustawienia/${k}`, { slownik: 'ustawienia', klucz: k, wartosc: { wartosc: v } }])));
        blad.className = wynik.klasa; blad.textContent = wynik.tekst;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
  }

  /* P21 (audyt 10.12, decyzja właściciela): godziny zmian zakładu i Magazynu stoją w „Plan zmian” (dawniej w „Progi i godziny”, a dni
     pracy i „Inne godziny” — tu). Tylko Menedżer (kontrakt: slowniki.zmiany/zmiany_magazyn.zapis = admin); id formularzy i pól bez zmian. */
  function dodajGodzinyZmian(el) {
    el.insertAdjacentHTML('beforeend', `
      <form id="formularz-zmian" class="admin-ustawienia admin-karta">
        <h3>Godziny zmian zakładu</h3>
        <p class="slaby">Obchody, raporty i „ta zmiana” w GK Produkcja liczą się od tych godzin; nocna kończy się następnego dnia (np. 22:00–06:00).</p>
        <div class="naglowek-zmian" aria-hidden="true"><span>Nr</span><span>Nazwa</span><span>Od</span><span>Do</span><span></span></div>
        <div id="wiersze-zmian"></div>
        <button type="button" id="dodaj-zmiane">+ Dodaj zmianę</button>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button type="submit">Zapisz godziny zmian</button></div>
      </form>
      <form id="formularz-zmian-mag" class="admin-ustawienia admin-karta">
        <h3>Godziny zmian Magazynu</h3>
        <p class="slaby">Magazyn pracuje we własnych godzinach; reszta zakładu wg „Godziny zmian zakładu” wyżej.</p>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Domyślnie 07:00–15:00, 15:00–22:00, 22:00–06:00. Zadania powtarzające się i cykliczne Magazynu, ich termin, przepadanie i odbiór liczą się
            od tych godzin. Numery zmian (I, II, III) są te same co w zakładzie. „Usuń godziny Magazynu” wraca do godzin zakładu.</p></details>
        <div class="naglowek-zmian" aria-hidden="true"><span>Nr</span><span>Nazwa</span><span>Od</span><span>Do</span><span></span></div>
        <div id="wiersze-zmian-mag"></div>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button type="button" id="zmiany-mag-zaklad">Usuń godziny Magazynu (licz jak zakład)</button>
          <button type="submit">Zapisz godziny Magazynu</button></div>
      </form>`);
    const wierszZmiany = (nr, z) => `<div class="wiersz-zmiany"><input name="nr" value="${esc(nr)}" aria-label="Numer zmiany" maxlength="4">
      <input name="nazwa" value="${esc((z && z.nazwa) || '')}" placeholder="Nazwa" aria-label="Nazwa zmiany">
      <input name="od" value="${esc((z && z.od) || '')}" placeholder="06:00" aria-label="Od">
      <input name="do" value="${esc((z && z.do) || '')}" placeholder="14:00" aria-label="Do">
      <button type="button" class="maly" data-usun-zmiane aria-label="Usuń zmianę">${P.ik('zamknij')}</button></div>`;
    const zm = (hala.slowniki && hala.slowniki.zmiany) || {};
    $('wiersze-zmian').innerHTML = Object.entries(zm).map(([nr, z]) => wierszZmiany(nr, z)).join('');
    $('dodaj-zmiane').addEventListener('click', () => $('wiersze-zmian').insertAdjacentHTML('beforeend', wierszZmiany('', null)));
    $('wiersze-zmian').addEventListener('click', ev => { if (ev.target.closest('[data-usun-zmiane]')) ev.target.closest('.wiersz-zmiany').remove(); });
    $('formularz-zmian').addEventListener('submit', async ev => {
      ev.preventDefault();
      const blad = ev.target.querySelector('p[role=alert]');
      const wiersze = [...document.querySelectorAll('.wiersz-zmiany')].map(w => ({ nr: w.querySelector('[name=nr]').value,
        nazwa: w.querySelector('[name=nazwa]').value, od: w.querySelector('[name=od]').value, do: w.querySelector('[name=do]').value }));
      const wynik = W.zmianyZFormularza(wiersze);
      if (wynik.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = wynik.bledy.join(' '); return; }
      // Etap 3: numer zmiany, który znika, a jest w szablonach checklist albo zleceniach stałych — tam przestanie pasować.
      const uzycia = W.uzyciaZmian(hala.slowniki, wynik.zmiany.map(z => z.nr));
      if (uzycia.length && !(await P.potwierdz('Zmienić numery zmian?', `${uzycia.join(' ')} Po zapisie popraw je w zadaniach cyklicznych `
        + 'i w Zadaniach → Zapisane — inaczej przestaną działać.', 'Zapisz mimo to'))) return;
      try {
        const obecne = (hala.slowniki && hala.slowniki.zmiany) || {};
        const zapisy = wynik.zmiany.filter(z => JSON.stringify(obecne[z.nr]) !== JSON.stringify(z.wartosc))
          .map(z => ['slownik.zapisany', `zmiany/${z.nr}`, { slownik: 'zmiany', klucz: z.nr, wartosc: z.wartosc }])
          .concat(Object.keys(obecne).filter(nr => !wynik.zmiany.some(z => z.nr === nr))
            .map(nr => ['slownik.usuniety', `zmiany/${nr}`, { slownik: 'zmiany', klucz: nr }]));
        blad.hidden = false; blad.className = 'slaby'; blad.textContent = 'Zapisuję…';
        const w = W.wynikZapisu(await P.zapiszWHubie(zapisy));
        blad.className = w.klasa; blad.textContent = w.tekst;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
    // D104: godziny zmian Magazynu (słownik zmiany_magazyn) — te same wiersze co zakład, numery I–III bez dodawania i usuwania.
    const zmMag = (hala.slowniki && hala.slowniki.zmiany_magazyn) || {};
    const nryMag = Object.keys(zmMag).length ? Object.keys(zmMag) : Object.keys(zm);
    $('wiersze-zmian-mag').innerHTML = nryMag.map(nr => { const z = zmMag[nr] || zm[nr]; return `<div class="wiersz-zmiany-mag"><input name="nr" value="${esc(nr)}" aria-label="Numer zmiany" maxlength="4" readonly>
      <input name="nazwa" value="${esc((z && z.nazwa) || '')}" aria-label="Nazwa zmiany">
      <input name="od" value="${esc((z && z.od) || '')}" aria-label="Od magazyn ${esc(nr)}">
      <input name="do" value="${esc((z && z.do) || '')}" aria-label="Do magazyn ${esc(nr)}"></div>`; }).join('');
    $('formularz-zmian-mag').addEventListener('submit', async ev => {
      ev.preventDefault();
      const blad = ev.target.querySelector('p[role=alert]');
      const wynik = W.zmianyZFormularza([...document.querySelectorAll('.wiersz-zmiany-mag')].map(w => ({ nr: w.querySelector('[name=nr]').value,
        nazwa: w.querySelector('[name=nazwa]').value, od: w.querySelector('[name=od]').value, do: w.querySelector('[name=do]').value })));
      if (wynik.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = wynik.bledy.join(' '); return; }
      try {
        const obecne = (hala.slowniki && hala.slowniki.zmiany_magazyn) || {};
        const zapisy = wynik.zmiany.filter(z => JSON.stringify(obecne[z.nr]) !== JSON.stringify(z.wartosc))
          .map(z => ['slownik.zapisany', `zmiany_magazyn/${z.nr}`, { slownik: 'zmiany_magazyn', klucz: z.nr, wartosc: z.wartosc }]);
        blad.hidden = false; blad.className = 'slaby'; blad.textContent = 'Zapisuję…';
        const w = W.wynikZapisu(await P.zapiszWHubie(zapisy));
        blad.className = w.klasa; blad.textContent = w.tekst;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
    $('zmiany-mag-zaklad').addEventListener('click', async () => {
      const blad = $('formularz-zmian-mag').querySelector('p[role=alert]');
      const obecne = Object.keys((hala.slowniki && hala.slowniki.zmiany_magazyn) || {});
      if (!obecne.length) { blad.hidden = false; blad.className = 'slaby'; blad.textContent = 'Magazyn już pracuje wg zmian zakładu.'; return; }
      // P22 (audyt 10.12): godziny zakładu ze słownika, nie wpisane na sztywno (po zmianie godzin zakładu okno mówiło nieprawdę).
      if (!(await P.potwierdz('Usunąć godziny Magazynu?', `Magazyn przestanie mieć własne godziny — nowe zadania (także cykliczne) Magazynu będą liczone wg zmian zakładu (${W.godzinyZmianOpis(zm)}). Istniejące zadania zostają bez zmian.`, 'Usuń godziny Magazynu'))) return;
      try {
        const w = W.wynikZapisu(await P.zapiszWHubie(obecne.map(nr => ['slownik.usuniety', `zmiany_magazyn/${nr}`, { slownik: 'zmiany_magazyn', klucz: nr }])));
        blad.hidden = false; blad.className = w.klasa; blad.textContent = w.tekst;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
  }

  // ------------------------------------------------------------ plan zmian zakładu (D95)

  /* Które zmiany pracują w który dzień — Menedżer i Kierownik zakładu. Brak ustawień = jak dotąd (wszystkie zmiany codziennie).
     Plan niczego nie blokuje: praca poza planem dalej się zapisuje (Poza planem zakładu); plan zawęża tylko zlecenia stałe i
     checklisty „codziennie”, a „Zleć teraz” działa zawsze. Wiersze z liczeniem — W.planDoFormularza, W.planZeStanu,
     W.skutkiPlanu (panel/web/widok.js, testy w widok-testy.js). */
  /* K-P14 (wybór właściciela 2026-12-07): na górze jedno zdanie, reszta instrukcji w zwiniętym „Jak to działa”.
     Czytelność 2 (właściciel 2026-12-09, pkt 8): siatka dni × zmiany — dni w kolumnach (Pn…Nd), zmiany w wierszach, w komórce przełącznik
     „pracuje / wolne”; godziny tylko po „Inne godziny” przy dniu (rozwinięte same, gdy dzień ma już własne). Na telefonie dzień to wiersz
     (Pn | I | II | III), godziny pod nim. Pola i zapis bez zmian: blok dnia .plan-dzien[data-dzien], pole wyboru i godziny z data-nr. */
  function rysujPlan(el) {
    const zmiany = (hala.slowniki && hala.slowniki.zmiany) || {};
    // P21: tu stoją też formularze godzin zmian — nie przerysowujemy (i nie kasujemy wpisywanego), dopóki słowniki są te same.
    const odcisk = 'plan:' + JSON.stringify([zmiany, (hala.slowniki || {}).plan_zmian || {}, (hala.slowniki || {}).zmiany_magazyn || {}, jestAdmin()]);
    if (el.dataset.odcisk === odcisk && el.querySelector('#formularz-planu')) return;
    el.dataset.odcisk = odcisk;
    const nry = Object.keys(zmiany);
    const obecny = (hala.slowniki && hala.slowniki.plan_zmian) || {};
    const stan0 = W.planDoFormularza(obecny, zmiany);
    const DNI_KROTKO = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
    const dzienDuzy = i => W.DNI_NAZWY[i].replace(/^./, c => c.toUpperCase());
    // Komórka: przełącznik zmiany w dniu (na telefonie z numerem zmiany, na komputerze numer stoi w nagłówku wiersza).
    const przelaczniki = (w, kto) => nry.map(nr => `<label class="plan-zmiana"><input type="checkbox" data-nr="${esc(nr)}"${w.zmiany.includes(nr) ? ' checked' : ''}
        aria-label="${esc(kto)} — ${esc(zmiany[nr].nazwa || nr)}"><span class="plan-zmiana-nr" aria-hidden="true">${esc(nr)}</span></label>`).join('');
    const godzinyDnia = (w, kto) => {
      const wlasne = nry.some(nr => ((w.godziny || {})[nr] || {}).od || ((w.godziny || {})[nr] || {}).do);
      return `<details class="plan-godziny"${wlasne ? ' open' : ''}><summary title="Inne godziny tego dnia">Inne godziny</summary>${nry.map(nr => {
        const g = (w.godziny || {})[nr] || {};
        return `<div class="plan-godzina"><span>${esc(zmiany[nr].nazwa || nr)}</span>
          <input data-od data-nr="${esc(nr)}" value="${esc(g.od || '')}" placeholder="${esc(zmiany[nr].od)}" aria-label="${esc(kto)}, ${esc(zmiany[nr].nazwa || nr)} — od" maxlength="5">
          <input data-do data-nr="${esc(nr)}" value="${esc(g.do || '')}" placeholder="${esc(zmiany[nr].do)}" aria-label="${esc(kto)}, ${esc(zmiany[nr].nazwa || nr)} — do" maxlength="5"></div>`;
      }).join('')}</details>`;
    };
    const wyjatek = w => `<div class="plan-dzien plan-wyjatek"><div class="plan-wyjatek-gora">
        <input type="date" data-data value="${esc(w.data || '')}" aria-label="Data wyjątku">
        <input data-uwaga value="${esc(w.uwaga || '')}" placeholder="Uwaga, np. Wigilia" maxlength="200" aria-label="Uwaga do wyjątku">
        <button type="button" class="maly" data-usun-wyjatek aria-label="Usuń wyjątek">${P.ik('zamknij')}</button></div>
        <div class="plan-wyjatek-zmiany">${przelaczniki(w, w.data || 'Wyjątek')}</div>${godzinyDnia(w, w.data || 'Wyjątek')}</div>`;
    el.innerHTML = `
      <form id="formularz-planu" class="admin-ustawienia admin-karta" style="--zmian: ${nry.length}">
        <h3>Plan zmian zakładu</h3>
        <p class="slaby">Zaznacz zmiany, które pracują w dany dzień — dzień bez zaznaczenia oznacza, że zakład nie pracuje.</p>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Zapis ustawia wszystkie siedem dni. Zmiana należy do dnia, w którym się
            zaczyna: nocna z piątku trwa w sobotę do 6:00. Inne godziny zmiany w danym dniu wpiszesz po „Inne godziny” przy dniu (puste = godziny z „Godziny zmian zakładu” niżej).</p>
          <p class="slaby">Plan nie blokuje pracy: zapisy poza planem dalej działają, tylko są oznaczone „Poza planem zakładu”. Zapisane zadania (także cykliczne)
            nie powstają na zmiany spoza planu; „Zleć teraz” działa zawsze. Bez ustawień wszystko działa jak dotąd.</p></details>
        <div class="plan-siatka">
          <div class="plan-wiersze" aria-hidden="true"><span class="plan-rog"></span>${nry.map(nr => `<span class="plan-wiersz-zmiany"><b>${esc(zmiany[nr].nazwa || nr)}</b>
            <span class="slaby">${esc(zmiany[nr].od || '')}–${esc(zmiany[nr].do || '')}</span></span>`).join('')}</div>
          ${stan0.dni.map((w, i) => `<div class="plan-dzien" data-dzien="${i}" role="group" aria-label="${esc(dzienDuzy(i))}">
            <h4><abbr title="${esc(dzienDuzy(i))}">${DNI_KROTKO[i]}</abbr></h4>${przelaczniki(w, dzienDuzy(i))}${godzinyDnia(w, dzienDuzy(i))}</div>`).join('')}
        </div>
        <h4>Dni inne niż zwykle</h4>
        <p class="slaby">Dzień z datą (np. Wigilia albo praca w święto) ma pierwszeństwo przed dniem tygodnia.</p>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Gdy plan ma jakikolwiek dzień tygodnia, święta ustawowe są wolne (nie dotyczy zapisanych zadań z jawnymi datami albo bez pomijania świąt).
            Pracę w święto dopisz tu, z zaznaczoną zmianą.</p></details>
        <div id="plan-wyjatki">${stan0.wyjatki.map(wyjatek).join('')}</div>
        <button type="button" id="plan-dodaj-wyjatek">+ Dodaj dzień</button>
        <div id="plan-skutki" class="plan-skutki" aria-live="polite"></div>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button class="glowny" type="submit">Zapisz plan</button></div>
      </form>`;
    // Czytelność 2: przełączniki i godziny zmiany leżą w różnych miejscach bloku dnia — łączy je data-nr (format stanu bez zmian).
    const czytaj = blok => {
      const zm = [], godziny = {};
      for (const cb of blok.querySelectorAll('input[type=checkbox][data-nr]')) {
        const nr = cb.dataset.nr, pole = k => [...blok.querySelectorAll(`[data-${k}]`)].find(x => x.dataset.nr === nr);
        const od = (pole('od') || { value: '' }).value.trim(), dd = (pole('do') || { value: '' }).value.trim();
        if (cb.checked) zm.push(nr);
        if (od || dd) godziny[nr] = { od, do: dd };
      }
      return { zmiany: zm, godziny };
    };
    const stanZFormularza = () => ({
      dni: [...el.querySelectorAll('.plan-dzien[data-dzien]')].map(czytaj),
      wyjatki: [...el.querySelectorAll('.plan-wyjatek')].map(b => Object.assign(czytaj(b), { data: b.querySelector('[data-data]').value, uwaga: b.querySelector('[data-uwaga]').value })),
    });
    const liczPlan = () => {
      const stan = stanZFormularza(), w = W.planZeStanu(stan, zmiany);
      return { stan, plan: w.plan, bledy: w.bledy, zapisy: w.bledy.length ? [] : W.planZmianZapisy(w.plan, obecny) };
    };
    const odswiez = () => {
      const w = liczPlan(), pole = $('plan-skutki');
      if (w.bledy.length) { pole.innerHTML = `<p class="blad">${w.bledy.map(esc).join('<br>')}</p>`; return; }
      const s = W.skutkiPlanu(w.stan, w.plan, obecny, hala.slowniki, hala.teraz());
      const lista = (naglowek, l) => l.length ? `<p><b>${esc(naglowek)}</b></p><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
      const ostrzezenie = s.bezWpisu.length
        ? `<p class="blad">Zapisany plan nie ma wpisu dla: ${esc(s.bezWpisu.join(', ').toLowerCase())}. W te dni zakład pracuje na wszystkich zmianach. Zapis planu ustawi wpis dla każdego dnia.</p>` : '';
      pole.innerHTML = ostrzezenie + (w.zapisy.length
        ? `<h4>Co się zmieni</h4>${lista('Plan po zapisie', s.opis)}${s.swieta ? '<p class="slaby">Święta ustawowe: zakład nie pracuje (poza dniami dopisanymi wyżej).</p>' : ''}
           ${lista('Najbliższe 14 dni — zapisane zadania (także cykliczne)', s.ubytki.concat(s.przybytki)) || '<p class="slaby">Żadne zapisane zadanie nie zmieni terminów w najbliższych 14 dniach.</p>'}
           <p class="slaby">Zadania już utworzone zostają bez zmian.</p>`
        : '<p class="slaby">Plan jest taki sam jak zapisany.</p>');
    };
    // Przegląd 2026-12-05: nasłuch na formularzu planu, nie na wspólnym #admin-tresc — tamten zostawał po przejściu do Urlopów,
    // Pracowników itd. i każde wpisanie znaku tam szukało nieistniejącego #plan-skutki (baner „Ta czynność się nie udała”),
    // a każde wejście w Plan zmian dokładało kolejny nasłuch.
    $('formularz-planu').addEventListener('input', odswiez);
    $('formularz-planu').addEventListener('change', odswiez);
    $('plan-dodaj-wyjatek').addEventListener('click', () => {
      $('plan-wyjatki').insertAdjacentHTML('beforeend', wyjatek({ data: '', zmiany: [], godziny: {} }));
      odswiez();
    });
    $('plan-wyjatki').addEventListener('click', ev => {
      const b = ev.target.closest('[data-usun-wyjatek]');
      if (b) { b.closest('.plan-wyjatek').remove(); odswiez(); }
    });
    $('formularz-planu').addEventListener('submit', async ev => {
      ev.preventDefault();
      const blad = ev.target.querySelector('p[role=alert]');
      const w = liczPlan();
      if (w.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = w.bledy.join(' '); return; }
      const s = W.skutkiPlanu(w.stan, w.plan, obecny, hala.slowniki, hala.teraz());
      if (s.ubytki.length && !(await P.potwierdz('Zapisać plan zmian?', `${s.ubytki.join('. ')}.`, 'Zapisz plan'))) return;
      try {
        blad.hidden = false; blad.className = 'slaby'; blad.textContent = 'Zapisuję…';
        const wynik = W.wynikZapisu(await P.zapiszWHubie(w.zapisy));
        blad.className = wynik.klasa; blad.textContent = wynik.tekst;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
    odswiez();
    if (jestAdmin()) dodajGodzinyZmian(el);      // P21: godziny zmian zakładu i Magazynu pod planem (tylko Menedżer)
  }

  // ------------------------------------------------------------ ustawienia techniczne: kopie i tunel (2026-11-10)

  /* Dwa formularze, które były przy progach i godzinach obok rzeczy dla kierownika, a są techniczne: kopie poza
     komputerem i „Tunel i GitHub”. Stoją w części „Serwer” (kod 'serwis', dawny Serwis) pod stanem dostępu z
     telefonów, do którego należą — i tak prowadzą tam ścieżki z serwera („Ustawienia → Serwer → Tunel i GitHub”). */
  /* Porządek Ustawień (właściciel 2026-12-17): oba formularze są treścią zwijanych kart „Kopie poza komputerem” i „Tunel i GitHub” (nagłówek
     ze stanem i zdaniem ma karta, nie formularz). Etykieta nad polem, podpowiedź pod polem, pola najwyżej tak szerokie jak w oknach
     Administracji, przyciski zapisu razem na dole. Id formularzy i pól bez zmian. */
  const FORMULARZE_KOPII_I_TUNELU = {
    kopie: `
      <form id="formularz-kopii" class="admin-ustawienia" autocomplete="off">
        <p class="slaby" id="kopie-opis">Wczytuję…</p>
        <ul id="kopie-lista" class="lista-zwykla slaby"></ul>
        <label>Folder kopii
          <input name="kopia_folder" placeholder="np. E:\\GK-kopie" autocapitalize="none" spellcheck="false">
          <span class="slaby">Dysk zewnętrzny albo folder OneDrive / Dysk Google — tylko na kopie, nigdy na żywą bazę.</span></label>
        <label>Przechowuj zdjęcia (miesięcy)
          <input name="retencja_zdjec_mies" type="number" min="1" max="120" placeholder="puste = bez kasowania">
          <span class="slaby">Starsze zdjęcia znikają na zawsze — z serwera i z kopii (RODO). Puste pole: nic nie kasujemy.</span></label>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Kopia bazy jest bez tokenów i kluczy. Serwer trzyma 7 dziennych, 4 tygodniowe i 12 miesięcznych kopii, a co godzinę robi też
            kopię na tym komputerze (lista wyżej). Co zrobić, gdy dysk padnie: Instrukcja biura, punkt 3b.</p></details>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button type="button" data-akcja="kopia-teraz">Zrób kopię teraz</button>
          <button type="submit">Zapisz ustawienia kopii</button></div>
      </form>`,
    tunel: `
      <form id="formularz-dostepu" class="admin-ustawienia" autocomplete="off">
        <div id="pola-dostepu" class="admin-ustawienia"><p class="slaby">Wczytuję…</p></div>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Telefony otwierają aplikacje ze stałego adresu (GitHub Pages), a dane idą tunelem Cloudflare do serwera. „Szybki” tunel ma
            adres losowy — serwer sam wpisuje go na stały adres i telefony znajdują go same; „Stały” wymaga własnej domeny w Cloudflare. Stan, adresy
            i kody QR — w karcie „Dostęp z telefonów”. Token GitHub robi się raz — Instrukcja biura, punkt 2.</p></details>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button type="submit">Zapisz tunel i GitHub</button></div>
      </form>
      <form id="formularz-stalego" class="admin-ustawienia" autocomplete="off">
        <h4>Stały adres (Cloudflare)</h4>
        <p class="slaby">Z tokenem i adresem z panelu Cloudflare telefony łączą się zawsze pod tym samym adresem, także zaraz po aktualizacji serwera — a gdy stały adres nie odpowie, serwer sam wróci do adresu losowego.</p>
        <div id="pola-stalego" class="admin-ustawienia"><p class="slaby">Wczytuję…</p></div>
        <p class="blad" role="alert" hidden></p>
        <div class="przyciski"><button type="button" data-akcja="wylacz-staly" hidden>Wyłącz stały adres</button>
          <button type="submit">Zapisz</button></div>
      </form>`,
  };

  function podlaczKopieITunel() {
    wczytajDostep().then(() => wypelnijDostep());
    wczytajKopie().then(() => wypelnijKopie());
    $('formularz-kopii').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, blad = f.querySelector('.blad');
      const w = W.kopieZFormularza({ kopia_folder: f.kopia_folder.value, retencja_zdjec_mies: f.retencja_zdjec_mies.value });
      if (w.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = w.bledy.join(' '); return; }
      if (w.dane.retencja_zdjec_mies && w.dane.retencja_zdjec_mies !== ((kopieStan || {}).ustawienia || {}).retencja_zdjec_mies
          && !(await P.potwierdz('Kasować stare zdjęcia?', `Zdjęcia starsze niż ${w.dane.retencja_zdjec_mies} mies. znikną z serwera i z kopii `
            + 'poza komputerem — na zawsze. Zdarzenia (awarie, zadania) zostają.', 'Kasuj stare'))) return;
      try {
        kopieStan = await hala.admin('POST', '/api/v1/admin/kopie', w.dane);
        rysujStanKopii();
        blad.hidden = false; blad.className = 'ok';
        blad.textContent = w.dane.kopia_folder ? 'Zapisane. Pierwsza kopia zrobi się sama w ciągu kilku minut (albo „Zrób kopię teraz”).' : 'Zapisane.';
        alarmyCzas = 0;
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
    $('formularz-dostepu').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, blad = f.querySelector('.blad');
      // Adres i token tunelu stałego zmienia tylko karta „Stały adres (Cloudflare)” niżej — tu idzie zapisany adres, token bez zmian.
      const u = (dostepStan || {}).ustawienia || {};
      const w = W.dostepZFormularza({ tunel_tryb: f.tunel_tryb.value, tunel_adres: u.tunel_adres || '', tunel_token: '',
                                      github_repo: f.github_repo.value, github_token: f.github_token.value,
                                      usun_github_token: !!(f.usun_github_token && f.usun_github_token.checked) }, u);
      if (w.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = w.bledy.join(' '); otworzDlaSerwisu(); return; }
      try {
        dostepStan = await hala.admin('POST', '/api/v1/admin/dostep', w.dane); dostepCzas = Date.now();
        wypelnijDostep(true);
        const b2 = $('formularz-dostepu').querySelector('.blad');
        b2.hidden = false; b2.className = 'ok';
        b2.textContent = P.sciezka('Zapisane. Stan tunelu: Ustawienia → Serwer → Dostęp z telefonów.');
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    });
    // Wydanie 5: stały adres Cloudflare — zapis włącza tunel stały, „Wyłącz” wraca do adresu losowego i usuwa token.
    const zapiszStaly = async (w, komunikat) => {
      const blad = $('formularz-stalego').querySelector('.blad');
      if (w.bledy.length) { blad.hidden = false; blad.className = 'blad'; blad.textContent = w.bledy.join(' '); return; }
      try {
        dostepStan = await hala.admin('POST', '/api/v1/admin/dostep', w.dane); dostepCzas = Date.now();
        wypelnijDostep(true);
        const b2 = $('formularz-stalego').querySelector('.blad');
        b2.hidden = false; b2.className = 'ok'; b2.textContent = P.sciezka(komunikat);
      } catch (e) { blad.hidden = false; blad.className = 'blad'; blad.textContent = P.komunikatBledu(e); }
    };
    $('formularz-stalego').addEventListener('submit', ev => {
      ev.preventDefault();
      const f = ev.target;
      zapiszStaly(W.stalyAdresZFormularza({ tunel_adres: f.tunel_adres.value, tunel_token: f.tunel_token.value }, (dostepStan || {}).ustawienia),
        'Zapisane. Serwer łączy się stałym adresem — stan: Ustawienia → Serwer → Dostęp z telefonów.');
    });
    $('formularz-stalego').addEventListener('click', async ev => {
      if (!ev.target.closest('[data-akcja="wylacz-staly"]')) return;
      if (!(await P.potwierdz('Wyłączyć stały adres?', 'Telefony wrócą do adresu losowego, który zmienia się po każdym uruchomieniu serwera. '
        + 'Zapisany token tunelu zostanie usunięty z serwera.', 'Wyłącz'))) return;
      zapiszStaly(W.stalyAdresZFormularza({}, null, true), 'Wyłączone. Serwer łączy się adresem losowym.');
    });
  }

  // ------------------------------------------------------------ kopie poza komputerem (etap 2)

  /* Ustawienie folderu i retencji w hubie (meta, nie słownik — ścieżka dotyczy komputera w biurze i hub sprawdza ją na
     dysku). Pola wypełniamy raz (przerysowanie nie kasuje wpisywanego), stan odświeżamy przy wejściu i po „teraz”. */
  let kopieStan = null, wczytujeKopie = null;
  function wczytajKopie() {
    if (wczytujeKopie) return wczytujeKopie;
    wczytujeKopie = hala.admin('GET', '/api/v1/admin/kopie')
      .then(r => { kopieStan = r; })
      .catch(e => { kopieStan = null; const o = $('kopie-opis'); if (o) o.textContent = P.komunikatBledu(e); })
      .finally(() => { wczytujeKopie = null; rysujStanKopii(); });
    return wczytujeKopie;
  }
  function wypelnijKopie() {
    const f = $('formularz-kopii');
    if (!f || !kopieStan || f.dataset.gotowe) return;
    f.dataset.gotowe = '1';
    f.kopia_folder.value = kopieStan.ustawienia.kopia_folder || '';
    f.retencja_zdjec_mies.value = kopieStan.ustawienia.retencja_zdjec_mies || '';
  }
  function rysujStanKopii() {
    if (!kopieStan || !$('kopie-opis')) return;
    const s = W.stanKopii(kopieStan, hala.teraz());
    $('serwis-kopie-stan').innerHTML = `<span class="znacznik ${s.kolor}">${esc(s.stan)}</span>`;
    $('kopie-opis').textContent = s.opis;
    // Czytelność 2 (pkt 10): ostrzeżenie chroniące dane (brak kopii poza komputerem, folder niedostępny, stara kopia, błąd) — wstęga na wierzchu.
    // P23 (audyt 10.12): gdy ten sam alarm stoi już banerem u góry Administracji, w sekcji zwykłe (czerwone) zdanie — nie drugi baner.
    const naGorze = (alarmy || []).some(a => a.kod === 'kopia');
    // Porządek Ustawień (17.12): w karcie bez drugiej wstęgi — czerwone zdanie (stan i tak stoi plakietką w nagłówku karty).
    $('kopie-opis').className = s.kolor === 'alarm' ? 'tekst-alarm' : 'slaby';
    void naGorze;
    $('kopie-lista').innerHTML = [s.lokalna, ...s.kopie.map(k => 'Poza komputerem: ' + k)].filter(Boolean)
      .map(t => `<li>${esc(t)}</li>`).join('');
  }
  async function kopiaTeraz() {
    kopieStan = await hala.admin('POST', '/api/v1/admin/kopie/teraz', {});
    rysujStanKopii();
    P.komunikat('Kopiuję — stan odświeży się sam.', 'ok');
    // Pierwsza kopia zdjęć na pusty dysk trwa minuty — patrzymy co 3 s, aż skończy (najwyżej 15 min).
    const koniec = Date.now() + 15 * 60000;
    while (Date.now() < koniec) {
      await new Promise(ok => setTimeout(ok, 3000));
      if (czesc !== 'serwis') return;
      await wczytajKopie();
      if (!kopieStan || !kopieStan.stan.trwa) break;
    }
    alarmyCzas = 0; wczytajAlarmy();
    const st = (kopieStan || {}).stan || {};
    P.komunikat(st.blad ? st.blad : 'Kopia gotowa.', st.blad ? 'blad' : 'ok');
  }

  // ------------------------------------------------------------ dostęp z telefonów (D33)

  /* Stan z huba (GET /api/v1/admin/dostep): ustawienia bez wartości tokenów, tunel, wersja na Pages. Odświeżany przy
     wejściu w część i co ~15 s, gdy jest otwarta (tunel łączy się kilka sekund, wysyłka trwa minutę). */
  let dostepStan = null, dostepCzas = 0, bladDostepu = '', bladDostepuCzas = 0, wczytujeDostep = null, wysyla = false;

  function wczytajDostep() {
    if (wczytujeDostep) return wczytujeDostep;
    wczytujeDostep = hala.admin('GET', '/api/v1/admin/dostep')
      .then(r => { dostepStan = r; bladDostepu = ''; dostepCzas = Date.now(); })
      .catch(e => { bladDostepu = P.komunikatBledu(e); bladDostepuCzas = Date.now(); })
      .finally(() => { wczytujeDostep = null; if (czesc === 'serwis') rysuj(); });
    return wczytujeDostep;
  }

  // ------------------------------------------------------------ serwis (UI etap 2)

  /* Serwis (właściciel 2026-10-12): rzeczy, do których administrator zagląda rzadko — dostęp z telefonów (tunel, Pages,
     kody QR, logowanie z internetu) i Połączenia GK — w jednej części, każda zwinięta pod nagłówkiem ze stanem, żeby
     było widać „czy wszystko gra” bez rozwijania. Czerwona karta „Sieć zakładu” stoi nad nimi, niezwinięta — to alarm.
     Rozwinięcie pamiętamy do wylogowania (przerysowanie co 20 s go nie zwija); Dostęp pierwszy raz rozwija się sam,
     gdy jest w nim coś do zrobienia (alarm sieci, konta zablokowane z internetu). */
  let serwisOtwarte = { dostep: null, polaczenia: false, zegary: false, kamery: false, kopie: false, tunel: false, siec: false };
  /* „Pokaż” przy alarmie prowadzi do formularza (sekcja = id formularza) — formularz leży w zwiniętej karcie, którą trzeba rozwinąć. */
  const KARTA_FORMULARZA = { 'formularz-kopii': 'kopie', 'formularz-dostepu': 'tunel' };

  /* Porządek Ustawień (właściciel 2026-12-17: „wygląda to na bałagan”): „Kopie i dane” to lista kart jednego wzoru — Sieć zakładu, Dostęp
     z telefonów, Połączenia GK, Różnice zegarów, Kamery, Kopie poza komputerem, Tunel i GitHub. Każda karta ma nagłówek ze stanem
     (plakietka) i jedno zdanie, szczegóły i formularze są zwinięte pod nagłówkiem (jeden mechanizm: details.serwis-czesc). Alarm sieci
     zakładu zostaje na wierzchu — czerwona karta z przyciskiem pod zdaniem. Id kart, formularzy i pól bez zmian (alarmy „Pokaż” → id). */
  const kartaSerwisu = (sekcja, tytul, zdanie, tresc) => `
        <details class="serwis-czesc admin-karta" id="serwis-${sekcja}" data-sekcja="${sekcja}" ${serwisOtwarte[sekcja] ? 'open' : ''}>
          <summary><h3>${tytul}</h3><span class="serwis-stan" id="serwis-${sekcja}-stan"></span><span class="serwis-zdanie" id="serwis-${sekcja}-zdanie">${zdanie}</span></summary>
          <div class="serwis-czesc-tresc" id="serwis-${sekcja}-tresc">${tresc || ''}</div>
        </details>`;

  function rysujSerwis(el) {
    if (!el.querySelector('#serwis-dostep')) {
      el.innerHTML = `
        <div id="serwis-siec"></div>${
        kartaSerwisu('dostep', 'Dostęp z telefonów', 'Telefony otwierają aplikacje ze stałego adresu, a dane idą tunelem do serwera w biurze.')}${
        kartaSerwisu('polaczenia', 'Połączenia GK', 'Programy na tym komputerze biorą konta z serwera — konta zakłada się w Pracownikach.')}${
        kartaSerwisu('zegary', 'Różnice zegarów', 'Czy cofnięty zegar telefonu zmieniłby komuś wynik odbioru zadania.')}${
        kartaSerwisu('kamery', 'Kamery', 'Rejestratory, kanały i kto widzi podgląd na żywo.')}${
        kartaSerwisu('kopie', 'Kopie poza komputerem', 'Raz na dobę serwer kopiuje bazę i nowe zdjęcia do folderu poza tym komputerem.', FORMULARZE_KOPII_I_TUNELU.kopie)}${
        kartaSerwisu('tunel', 'Tunel i GitHub', 'Tunel łączy telefony spoza sieci firmowej z serwerem w biurze.', FORMULARZE_KOPII_I_TUNELU.tunel)}
        <p class="slaby">Czyszczenie zadań (usuwanie historii) jest w <b>Zadania → Czyszczenie</b> — tylko dla Menedżera.</p>`;
      podlaczKopieITunel();
    }
    rysujDostep($('serwis-dostep-tresc'));
    rysujPolaczenia($('serwis-polaczenia-tresc'));
    rysujZegary($('serwis-zegary-tresc'));
    // Kamery (2026-12-14): rejestratory, kanały, kto widzi — kamery-admin.js; wczytuje się dopiero po rozwinięciu (rzadko używane).
    if (P.widoki.kameryAdmin && serwisOtwarte.kamery) P.widoki.kameryAdmin.rysuj($('serwis-kamery-tresc'));
  }

  /* Karta „Sieć zakładu”: przy alarmie (D35 — nikt nie wpisał sieci, a są złe hasła z internetu) czerwona, niezwinięta, przycisk „Wpisz mój
     adres” pod zdaniem; bez alarmu — zwykła zwinięta karta z adresami i drogą do „Progi alarmów”, gdzie się je zmienia. */
  function kartaSieci(lz) {
    if (lz.alarm) {
      return `<section class="admin-linia admin-karta karta-alarm alarm-sieci" role="alert">
        <h3>Sieć zakładu <span class="znacznik alarm">Ustaw</span></h3>
        <p class="tekst-alarm">${esc(lz.alarm.opis)}</p>
        ${lz.alarm.wpis ? '<div class="przyciski"><button type="button" class="maly" data-akcja="wpisz-moj-adres">Wpisz mój adres</button></div>' : ''}
      </section>`;
    }
    const siec = String((((hala.slowniki && hala.slowniki.ustawienia) || {}).siec_zakladu || {}).wartosc || '').trim();
    return kartaSerwisu('siec', 'Sieć zakładu', 'Złe hasła z sieci zakładu nie blokują kont z internetu.', `
      <p>${siec ? `Adresy: <b>${esc(siec)}</b>` : 'Nie wpisano adresów — liczą się tylko sieci lokalne (192.168…, 10…).'}</p>
      ${czesciDostepne().includes('ustawienia') ? '<div class="przyciski"><button type="button" class="maly" data-akcja="do-progow">Zmień w „Progi alarmów”</button></div>' : ''}`)
      .replace('<span class="serwis-stan" id="serwis-siec-stan"></span>',
        `<span class="serwis-stan" id="serwis-siec-stan"><span class="znacznik ${siec ? 'ok' : 'neutral'}">${siec ? 'Ustawiona' : 'Tylko sieci lokalne'}</span></span>`);
  }
  const czesciDostepne = () => W.czesciAdministracji(P.dostepAdministracji());

  // ------------------------------------------------------------ różnice zegarów (H1, przegląd 2026-12-05)

  /* „Czas serwera” (D88; od 2026-12-09 włączony domyślnie — D108): hub zapisuje, gdy telefon przy odbiorze zlecenia zmianowego miał
     zegar cofnięty o ponad 3 h. Tylko odczyt — nic tu nie włącza ani nie kasuje. Co pokazać liczy W.roznicaZegarow (testowane). Wczytujemy raz na wejście
     w Ustawienia (i przyciskiem „Odśwież”), nie co 20 s — dziennik zmienia się rzadko. */
  let zegary = null, bladZegarow = '', bladZegarowCzas = 0, wczytujeZegary = null;

  function wczytajZegary() {
    if (wczytujeZegary) return wczytujeZegary;
    wczytujeZegary = hala.admin('GET', '/api/v1/admin/cienie')
      .then(r => { zegary = r; bladZegarow = ''; })
      .catch(e => { bladZegarow = P.komunikatBledu(e); bladZegarowCzas = Date.now(); })
      .finally(() => { wczytujeZegary = null; if (czesc === 'serwis') rysuj(); });
    return wczytujeZegary;
  }

  function rysujZegary(el) {
    if (!el) return;
    if (zegary === null) {
      wstaw(el, `<p class="pusto">${esc(bladZegarow || 'Wczytuję…')}</p>`);
      if (W.wczytacPonownie(bladZegarow, bladZegarowCzas, Date.now())) wczytajZegary();
      return;
    }
    const r = W.roznicaZegarow(zegary, hala.pracownicy || []);
    wstaw($('serwis-zegary-stan'), `<span class="znacznik ${r.kolor}">${esc(r.stan)}</span>`);
    wstaw(el, `
      <p class="slaby">${esc(r.wstep)}</p>
      <p><span class="znacznik ${r.kolor}">${esc(r.stan)}</span> ${esc(r.opis)}</p>
      ${r.osoby.length ? `<h4>Kto</h4><ul class="lista-zwykla">${r.osoby.map(o => `<li>${esc(o.nazwa)}: ${o.ile}</li>`).join('')}</ul>` : ''}
      ${r.ostatnie.length ? `<h4>Ostatnie</h4><ul class="lista-zwykla">${r.ostatnie.map(w => `<li>${esc(w.kiedy)} · ${esc(w.osoba)} · zegar cofnięty o ${esc(w.roznica)}${w.zKolejki ? ' · <span class="slaby">telefon był bez sieci</span>' : ''}</li>`).join('')}</ul>` : ''}
      <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary><p class="slaby">${esc(r.stopka)}</p></details>
      <div class="przyciski"><button type="button" class="maly" data-akcja="odswiez-zegary">Odśwież</button></div>`);
  }

  /* Wstawia HTML tylko, gdy się zmienił — nagłówki i karta alarmu są przerysowywane co 20 s (P.narysuj). */
  function wstaw(el, html) {
    if (el && el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
  }

  /* Pola formularza „Tunel i GitHub” — raz po wczytaniu (i po zapisie), żeby przerysowanie nie kasowało wpisywanego. */
  // „Pokaż” przy alarmie tokenu i błąd w polu technicznym rozwijają „Dla serwisu” (pola mogą jeszcze się wczytywać — stąd flaga).
  let dlaSerwisuOtwarte = false;
  function otworzDlaSerwisu() { dlaSerwisuOtwarte = true; const d = $('dla-serwisu'); if (d) d.open = true; }
  function wypelnijDostep(poZapisie) {
    const el = $('pola-dostepu');
    if (!el || (el.dataset.gotowe && !poZapisie)) return;
    if (!dostepStan) { el.innerHTML = `<p class="blad">${esc(bladDostepu || 'Nie udało się wczytać ustawień tunelu.')}</p>`; return; }
    const u = dostepStan.ustawienia;
    const opcja = (w, t) => `<option value="${w}" ${u.tunel_tryb === w ? 'selected' : ''}>${t}</option>`;
    const zapisany = (k, co) => (u[k + '_ustawiony'] ? `<label class="zaznacz"><input type="checkbox" name="usun_${k}"> Usuń zapisany ${co}</label>` : '');
    // Tryb „Stały” w liście tylko, gdy jest czym go uruchomić (adres i token z karty „Stały adres (Cloudflare)”) albo już jest wybrany.
    const stalyGotowy = u.tunel_tryb === 'staly' || (u.tunel_adres && u.tunel_token_ustawiony);
    el.dataset.gotowe = '1';
    el.innerHTML = `
      <label>Tunel
        <select name="tunel_tryb">${opcja('brak', 'Wyłączony — tylko sieć firmowa')}${opcja('szybki', 'Szybki — adres losowy, zmienia się sam (zalecany)')}${stalyGotowy ? opcja('staly', 'Stały — adres z karty „Stały adres (Cloudflare)”') : ''}</select></label>
      <details class="wiecej-opcji dla-serwisu" id="dla-serwisu"${dlaSerwisuOtwarte ? ' open' : ''}><summary>Dla serwisu</summary><div class="admin-ustawienia">
      <label>Repozytorium GitHub Pages<input name="github_repo" value="${esc(u.github_repo || '')}" placeholder="milo252-gk/gk-panel-aplikacje" autocapitalize="none"></label>
      <label>Token GitHub
        <input name="github_token" type="password" autocomplete="off" placeholder="${u.github_token_ustawiony ? 'zapisany — zostaw puste, żeby nie zmieniać' : 'wklej token z GitHuba (github_pat_…)'}">
        <span class="slaby">Fine-grained, „Contents: Read and write” tylko do tego repozytorium.</span></label>
      ${zapisany('github_token', 'token GitHub')}</div></details>`;
    const st = $('pola-stalego');
    if (st) {
      const wlaczony = u.tunel_tryb === 'staly';
      st.innerHTML = `
        ${wlaczony && u.tunel_adres ? `<p>Włączony: <b>${esc(u.tunel_adres)}</b></p>` : ''}
        <label>Stały adres<input name="tunel_adres" value="${esc(u.tunel_adres || '')}" placeholder="https://gk.twojadomena.pl" autocapitalize="none" spellcheck="false"></label>
        <label>Token tunelu
          <input name="tunel_token" type="password" autocomplete="off" spellcheck="false" placeholder="${u.tunel_token_ustawiony ? 'zapisany — zostaw puste, żeby nie zmieniać' : 'wklej token albo całe polecenie z panelu Cloudflare'}"></label>`;
      const wyl = $('formularz-stalego').querySelector('[data-akcja="wylacz-staly"]');
      if (wyl) wyl.hidden = !(wlaczony || u.tunel_token_ustawiony || u.tunel_adres);
    }
  }

  function rysujDostep(el) {
    if (!dostepStan) { el.innerHTML = `<p class="pusto">${esc(bladDostepu || 'Wczytuję…')}</p>`; if (W.wczytacPonownie(bladDostepu, bladDostepuCzas, Date.now())) wczytajDostep(); return; }
    if (Date.now() - dostepCzas > 15000) wczytajDostep();
    const s = W.dostepZTelefonow(dostepStan, hala.teraz());
    const lz = W.logowanieZInternetu(dostepStan.logowanie, hala.teraz());
    const programy = W.programyNaPages(dostepStan, hala.teraz());
    // Serwis: alarm sieci zakładu nad zwiniętymi częściami, stan tunelu i wersji w nagłówku Dostępu.
    wstaw($('serwis-siec'), kartaSieci(lz));
    wstaw($('serwis-tunel-stan'), `<span class="znacznik ${s.tunel.kolor}">${esc(s.tunel.stan)}</span>`);
    const zablokowanych = lz.zablokowane.length;
    wstaw($('serwis-dostep-stan'), `<span class="znacznik ${s.tunel.kolor}">Tunel: ${esc(s.tunel.stan)}</span>
      <span class="znacznik ${s.wersja.kolor}">Stały adres: ${esc(s.wersja.stan)}</span>
      ${zablokowanych ? `<span class="znacznik alarm">Zablokowane z internetu: ${zablokowanych}</span>` : ''}`);
    const det = $('serwis-dostep');
    if (det && serwisOtwarte.dostep === null) { serwisOtwarte.dostep = !!zablokowanych; det.open = serwisOtwarte.dostep; }   // 17.12: alarm sieci ma własną kartę na wierzchu
    // Odcisk: przerysowanie co 20 s (P.narysuj) nie może migać kodami QR ani kasować zaznaczenia adresu. Godzina
    // sprawdzenia przez strażnika (co 2 min) zmienia tylko swój akapit — bez niej w odcisku.
    const straznik = s.tunel.straznik;
    const odcisk = JSON.stringify([s, lz, wysyla, programy], (k, w) => (k === 'straznik' && w ? w.kolor : w));
    if (el.dataset.odcisk === odcisk) {
      const p = el.querySelector('[data-straznik]');
      if (p && straznik) p.textContent = straznik.tekst;
      return;
    }
    el.dataset.odcisk = odcisk;
    const link = a => (a ? `<a href="${esc(a)}" target="_blank" rel="noopener">${esc(a)}</a>` : '');
    /* Czytelność 2 (właściciel 2026-12-09, pkt 10 + 11): jedno zdanie + zwinięte „Jak to działa”; ta sama nazwa we wszystkich programach —
       „Dostęp z telefonów” z pozycjami „Tunel” i „Stały adres (GitHub Pages)”. Stan (znaczniki, opisy z W.dostepZTelefonow) bez zmian. */
    el.innerHTML = `
      <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
        <p class="slaby">Na stałym adresie leży sam wygląd aplikacji, bez danych firmy: GK Produkcja (cztery wejścia), GK Strefa Płyt, GK Flota
          i GK Szkolenia. Kod QR pokaż albo wydrukuj — telefon zeskanuje go aparatem i doda aplikację do ekranu. Ustawienia tunelu i tokenu — karta „Tunel i GitHub” niżej.</p></details>
      <section class="admin-linia">
        <h3><span>Tunel <span class="znacznik ${s.tunel.kolor}">${esc(s.tunel.stan)}</span></span>
          <button type="button" class="maly" data-akcja="odswiez-dostep">Odśwież</button></h3>
        <p class="slaby">${esc(s.tunel.opis)}</p>
        ${s.tunel.adres ? `<p class="dostep-adres">Adres serwera: ${link(s.tunel.adres)}</p>` : ''}
        ${straznik ? `<p data-straznik class="${straznik.kolor === 'alarm' ? 'tekst-alarm' : 'slaby'}">${esc(straznik.tekst)}</p>` : ''}
      </section>
      <section class="admin-linia">
        <h3><span>Stały adres (GitHub Pages) <span class="znacznik ${s.wersja.kolor}">${esc(s.wersja.stan)}</span></span>
          <button type="button" class="maly${s.serwer ? '' : ' glowny'}" data-akcja="wyslij-pages" ${s.wyslij.mozna && !wysyla ? '' : 'disabled'}>${wysyla ? 'Wysyłam…' : 'Wyślij aplikacje na GitHub'}</button></h3>
        <p class="slaby">${esc(s.wersja.opis)}${s.wersja.ostatnio ? ` ${esc(s.wersja.ostatnio)}.` : ''}</p>
        ${s.wyslij.powod && !wysyla ? `<p class="slaby">${esc(s.wyslij.powod)}</p>` : ''}
        ${s.adres.opis && (dostepStan.ustawienia || {}).github_token_ustawiony ? `<p class="${s.adres.kolor === 'alarm' ? 'tekst-alarm' : 'slaby'}">${esc(s.adres.opis)}</p>` : ''}
        ${s.strona ? `<p class="dostep-adres">Strona: ${link(s.strona)}</p>` : '<p class="tekst-alarm">Wpisz repozytorium GitHub w Ustawieniach → Serwer → Tunel i GitHub.</p>'}
        <div class="dostep-aplikacje">${s.aplikacje.filter(a => a.adres).map(a => `
          <figure class="dostep-qr">
            <div class="dostep-kod" data-qr="${esc(a.adres)}" role="img" aria-label="Kod QR: ${esc(a.nazwa)}"></div>
            <figcaption><b>${esc(a.nazwa)}</b>${link(a.adres)}${a.opis ? `<span class="slaby">${esc(a.opis)}</span>` : ''}
              <button type="button" class="maly" data-akcja="drukuj-qr-aplikacji" data-app="${esc(a.app)}" aria-label="Drukuj kod ${esc(a.nazwa)}">Drukuj kod</button></figcaption>
          </figure>`).join('')}</div>
        <div class="przyciski"><button type="button" data-akcja="drukuj-qr-aplikacji">Drukuj wszystkie</button></div>
      </section>
      <section class="admin-linia">
        <h3><span>Logowanie z internetu <span class="znacznik ${lz.licznik.kolor}">${esc(String((dostepStan.logowanie || {}).zle_proby_godzina || 0))}</span></span></h3>
        <p class="slaby">${esc(lz.licznik.tekst)}.</p>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Konto po 10 złych hasłach z internetu czeka 3 minuty, po trzech takich seriach w ciągu doby jest zablokowane z internetu —
            w firmowym wifi loguje się dalej.</p></details>
        ${lz.zablokowane.map(z => `<div class="admin-maszyna" data-id="${esc(z.id)}"><span><b>${esc(z.nazwa)}</b>
          <span class="${z.konto ? 'tekst-alarm' : 'slaby'}">${esc(z.opis)}</span></span>
          <button type="button" class="maly" data-akcja="odblokuj">Odblokuj</button></div>`).join('')}
      </section>
      ${s.serwer ? `<section class="admin-linia">
        <h3><span>Aktualizacja serwera <span class="znacznik ${s.serwer.kolor}">${esc(s.serwer.stan)}</span></span>
          <button type="button" class="maly" data-akcja="do-serwera-gk">Otwórz „Aktualizacja serwera”</button></h3>
        <p class="slaby">Wersja serwera i przycisk „Zaktualizuj teraz” są w pierwszej pozycji Ustawień — „Aktualizacja serwera”.</p>
      </section>` : ''}
      <section class="admin-linia">
        <h3><span>GK Strefa Płyt i GK Flota</span></h3>
        <p class="slaby">W programach nic nie trzeba ustawiać — serwer sam wysyła ich aplikacje na stały adres.</p>
        <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
          <p class="slaby">Programy na tym komputerze same mówią serwerowi swój adres tunelu, a serwer wysyła ich aplikacje na tę samą
            stronę tym samym tokenem.</p></details>
        ${programy.map(p => `<div class="admin-maszyna"><span><b>${esc(p.nazwa)}</b> <span class="znacznik ${p.kolor}">${esc(p.stan)}</span>
          <span class="${p.kolor === 'alarm' ? 'tekst-alarm' : 'slaby'}">${esc(p.opis)}</span>
          ${p.adres ? `<span class="dostep-adres">Dla telefonów: ${link(p.adres)}</span>` : ''}
          ${p.adres_danych ? `<span class="slaby">Adres danych programu: ${esc(p.adres_danych)}</span>` : ''}</span></div>`).join('')}
      </section>`;
    P.sciezkaWTekstach(el);
    rysujKodyQR(el);
  }

  async function rysujKodyQR(el) {
    const pola = [...el.querySelectorAll('[data-qr]')];
    if (!pola.length) return;
    try {
      const ZX = await wczytajZXing();
      for (const p of pola) p.innerHTML = window.PanelEtykiety.svgQR(p.dataset.qr, ZX);
    } catch (e) { for (const p of pola) p.textContent = P.komunikatBledu(e); }
  }

  /* „Wpisz mój adres” (D35): dopisuje adres, z którego patrzy administrator, do sieci zakładu — zwykłym zapisem
     ustawienia, jak formularz Ustawień (hub sprawdza format). Logowanie z tej sieci przestaje się liczyć do blokad
     z internetu. Stan odświeżamy chwilę później — zapis idzie przez kolejkę. */
  async function wpiszMojAdres() {
    const lz = W.logowanieZInternetu(dostepStan && dostepStan.logowanie, hala.teraz());
    const wpis = lz.alarm && lz.alarm.wpis;
    if (!wpis) return;
    const obecna = String((((hala.slowniki && hala.slowniki.ustawienia) || {}).siec_zakladu || {}).wartosc || '').trim();
    if (!(await P.potwierdz('Wpisać ten adres jako sieć zakładu?', `${wpis} — rób to tylko w firmowej sieci (komputer w biurze `
      + 'albo telefon w firmowym wifi). Złe hasła z tego adresu nie będą blokować kont z internetu.', 'Wpisz'))) return;
    const wartosc = obecna ? `${obecna}, ${wpis}` : wpis;
    await hala.zapisz('slownik.zapisany', 'ustawienia/siec_zakladu', { slownik: 'ustawienia', klucz: 'siec_zakladu', wartosc: { wartosc } });
    P.komunikat(`Sieć zakładu: ${wartosc}`, 'ok');
    setTimeout(() => { wczytajDostep(); }, 1500);
  }

  async function wyslijNaPages() {
    if (!(await P.potwierdz('Wysłać aplikacje na GitHub?', 'Na publiczną stronę GitHub Pages trafia sam wygląd GK Produkcja (cztery wejścia) i adres '
      + 'tunelu — bez danych firmy. Telefony wezmą nową wersję same. GK Strefa Płyt i GK Flota serwer wysyła sam, bez tego przycisku.', 'Wyślij'))) return;
    wysyla = true; rysuj();
    try {
      const r = await hala.admin('POST', '/api/v1/admin/dostep/publikuj', {});
      dostepStan = r; dostepCzas = Date.now();
      P.komunikat(r.wynik && r.wynik.wyslane === 0 && !r.wynik.usuniete ? 'Na GitHub już była ta wersja.'
        : 'Wysłane — GitHub pokaże nową wersję za 1–2 minuty.', 'ok');
    } catch (e) {
      P.komunikat(P.komunikatBledu(e), 'blad');
      await wczytajDostep();
    } finally { wysyla = false; rysuj(); }
  }

  /* Właściciel 2026-10-15: „chcę móc wydrukować kody QR do wszystkich aplikacji, nie tylko produkcyjnych” — ten sam arkusz
     co okno „Kody QR aplikacji” (HalaKonto.drukujKodyAplikacji): aplikacje hali, GK Trasy, GK Flota, GK Szkolenia;
     na dole, które są bez kodu i dlaczego. app — jedna aplikacja (właściciel 2026-10-20: „każdy kod QR osobno”). */
  async function drukujKodyAplikacji(app) {
    try {
      const bez = await window.HalaKonto.drukujKodyAplikacji(hala, app);
      if (bez.niedziala.length) P.komunikat(`Bez kodu (program w biurze wyłączony albo jeszcze nie na GitHub Pages): ${bez.niedziala.join(', ')}`, 'uwaga');
    } catch (e) { P.komunikat(P.komunikatBledu(e), 'blad'); }
  }

  // ------------------------------------------------------------ połączenia GK (D32, wspolne/GK-KONTA.md §3)

  /* Klucz programu pokazujemy RAZ (w hubie jest tylko jego skrót) — po przerysowaniu go nie ma, więc trzymamy go
     w pamięci strony do zamknięcia tej części albo wylogowania. Nowy klucz czyści przypięcie instalacji programu. */
  let polaczenia = null, bladPolaczen = '', bladPolaczenCzas = 0, nowyKlucz = null, polaczeniaLokalne = false;
  // Jedno pytanie naraz: w Serwisie rysuje się też Dostęp (co 15 s), a każde rysowanie przed odpowiedzią pytałoby od nowa.
  let wczytujePolaczenia = null;

  function wczytajPolaczenia() {
    if (wczytujePolaczenia) return wczytujePolaczenia;
    wczytujePolaczenia = hala.admin('GET', '/api/v1/admin/polaczenia')
      .then(r => { polaczenia = r.polaczenia; polaczeniaLokalne = !!r.lokalne; bladPolaczen = ''; })
      .catch(e => { bladPolaczen = P.komunikatBledu(e); bladPolaczenCzas = Date.now(); })
      .finally(() => { wczytujePolaczenia = null; if (czesc === 'serwis') rysuj(); });
    return wczytujePolaczenia;
  }

  function rysujPolaczenia(el) {
    if (polaczenia === null) {
      el.innerHTML = `<p class="pusto">${esc(bladPolaczen || 'Wczytuję…')}</p>`; delete el.dataset.odcisk;
      if (W.wczytacPonownie(bladPolaczen, bladPolaczenCzas, Date.now())) wczytajPolaczenia();
      return;
    }
    // Serwis: stan każdego programu w nagłówku zwiniętej części — „Połączone” widać bez rozwijania.
    wstaw($('serwis-polaczenia-stan'), polaczenia.map(p => { const s = W.polaczenieGK(p, hala.teraz());
      return `<span class="znacznik ${s.kolor}">${esc(p.nazwa)}: ${esc(s.stan)}</span>`; }).join(' '));
    // Pole z kluczem rysujemy tylko raz — przerysowanie co 20 s nie może kasować zaznaczenia przy kopiowaniu.
    const odcisk = JSON.stringify([polaczenia, nowyKlucz, polaczeniaLokalne]);
    if (el.dataset.odcisk === odcisk) return;
    el.dataset.odcisk = odcisk;
    el.innerHTML = `
      <details class="wiecej-opcji jak-dziala"><summary>Jak to działa</summary>
        <p class="slaby">Serwer robi dla programów klucz i podaje go przez plik w profilu Windows — nic nie trzeba wklejać. Klucz ręczny
          („Utwórz klucz”) jest dla programu na innym komputerze: wpisz go tam razem z adresem serwera. Klucz widać tylko raz.</p></details>
      ${polaczenia.map(p => {
        const s = W.polaczenieGK(p, hala.teraz());
        const tutaj = polaczeniaLokalne && (!p.wlaczone || !p.lokalny);
        return `<section class="admin-linia" data-program="${esc(p.program)}">
          <h3><span>${esc(p.nazwa)} <span class="znacznik ${s.kolor}">${esc(s.stan)}</span></span>
            <span>${p.wlaczone ? '<button type="button" class="maly" data-akcja="wylacz-polaczenie">Wyłącz</button>' : ''}
            <button type="button" class="maly" data-akcja="nowy-klucz">${p.klucz ? 'Nowy klucz' : 'Utwórz klucz'}</button>
            ${tutaj ? '<button type="button" class="maly" data-akcja="polacz-lokalnie">Połącz na tym komputerze</button>' : ''}</span></h3>
          <p class="slaby">${esc(s.opis)}</p>
          ${nowyKlucz && nowyKlucz.program === p.program ? `<div class="nowy-klucz"><b>Klucz — skopiuj teraz, więcej go nie zobaczysz:</b>
            <input readonly value="${esc(nowyKlucz.klucz)}" aria-label="Klucz ${esc(p.nazwa)}">
            <button type="button" class="maly" data-akcja="kopiuj-klucz">Kopiuj</button></div>` : ''}
        </section>`;
      }).join('')}
      <div class="przyciski"><button type="button" class="maly" data-akcja="odswiez-polaczenia">Odśwież stan</button></div>`;
  }

  async function nowyKluczProgramu(program, nazwa) {
    const byl = (polaczenia || []).find(p => p.program === program);
    if (byl && byl.klucz && !(await P.potwierdz(`Nowy klucz ${nazwa}?`,
      'Stary klucz przestanie działać od razu — wpisz nowy w ustawieniach programu. Program na tym komputerze połączysz bez '
      + 'klucza przyciskiem „Połącz na tym komputerze”.', 'Utwórz nowy'))) return;
    const r = await hala.admin('POST', '/api/v1/admin/polaczenia', { program, akcja: 'nowy_klucz' });
    nowyKlucz = { program, klucz: r.klucz };
    await wczytajPolaczenia();
  }

  // ------------------------------------------------------------ etykiety QR (druk — Maszyny → „🖨 Drukuj etykiety”)

  // etykietyRodzaje null = wszystko, co jest do wyboru (D51: przy jednej linii bez stanowisk — same maszyny).
  let etykietyLinie = [], etykietyRodzaje = null;
  const rodzajeEtykiet = sl => etykietyRodzaje || window.PanelEtykiety.rodzajeDoWyboru(sl);

  function rysujEtykiety(el) {
    const sl = hala.slowniki || {};
    const lista = window.PanelEtykiety.pozycje(sl, { linie: etykietyLinie, rodzaje: rodzajeEtykiet(sl) });
    if (!el.querySelector('#formularz-etykiet')) {
      el.innerHTML = `
        <form id="formularz-etykiet" class="admin-ustawienia admin-linia admin-karta" onsubmit="return false">
          <p class="slaby">Naklejki z kodami do obchodów i zgłoszeń ze skanu. Kartka A4: 1, 2 albo 4 kody — drukuj w skali 100 %
            na papierze samoprzylepnym albo zwykłym i zalaminuj.</p>
          <fieldset ${W.wieleLinii(sl) ? '' : 'hidden'}><legend>Linie (nic nie zaznaczone = wszystkie)</legend><div class="zaznaczenia">
            ${Object.entries(sl.linie || {}).map(([k, l]) => `<label class="zaznacz"><input type="checkbox" name="linie" value="${esc(k)}"> ${esc((l && l.nazwa) || k)}</label>`).join('')}
          </div></fieldset>
          <fieldset><legend>Co drukować</legend><div class="zaznaczenia">
            ${window.PanelEtykiety.rodzajeDoWyboru(sl).map(r => `<label class="zaznacz"><input type="checkbox" name="rodzaje" value="${r}"
              ${rodzajeEtykiet(sl).includes(r) ? 'checked' : ''}> ${{ linie: 'Linie', stanowiska: 'Stanowiska', maszyny: 'Maszyny' }[r]}</label>`).join('')}
          </div></fieldset>
          <div class="przyciski"><button type="button" class="glowny" data-akcja="drukuj-etykiety">Drukuj</button>
            <span id="etykiet-ile" class="slaby"></span></div>
        </form>`;
      $('formularz-etykiet').addEventListener('change', () => {
        const f = $('formularz-etykiet');
        etykietyLinie = [...f.querySelectorAll('input[name=linie]:checked')].map(x => x.value);
        etykietyRodzaje = [...f.querySelectorAll('input[name=rodzaje]:checked')].map(x => x.value);
        rysuj();
      });
    }
    $('etykiet-ile').textContent = lista.length ? `Etykiet: ${lista.length}` : 'Nic nie wybrano';
  }

  /* Koder QR jest w bibliotece ZXing (360 kB) — wczytujemy ją dopiero przy rysowaniu kodów, nie przy każdym starcie
     Panelu. Jeden wczytywacz dla całego Panelu i okna Moje konto (HalaKonto). */
  const wczytajZXing = () => window.HalaKonto.wczytajZXing();

  /* kod maszyny — D61 (właściciel 2026-10-14: „kody QR … do całości i poszczególnych maszyn pojedynczo”): etykieta
     jednej maszyny (np. zniszczona naklejka); bez kodu — arkusz wybranych linii i rodzajów (wszystkie). Druk w ukrytej
     ramce (PanelEtykiety.drukuj — ten sam arkusz co w oknie „🖨 Kody QR”), nie druk całej strony Panelu. */
  async function drukujEtykiety(kod) {
    const lista = kod ? window.PanelEtykiety.pozycje(hala.slowniki || {}, { linie: [], rodzaje: ['maszyny'] }).filter(p => p.kod === kod)
      : window.PanelEtykiety.pozycje(hala.slowniki || {}, { linie: etykietyLinie, rodzaje: rodzajeEtykiet(hala.slowniki || {}) });
    await window.PanelEtykiety.drukuj(lista, kod ? `Etykieta QR ${kod}` : 'Etykiety QR maszyn');
  }

  /* Identyfikatory osób (HALA:P — logowanie skanem w GK Produkcja, UR i KJ): jednej osoby albo wszystkich z listy (z filtrem
     wyszukiwania i „Pokaż wyłączone” — PanelEtykiety.identyfikatory i tak pomija wyłączonych i konta bez aplikacji ze skanem). */
  function identyfikatoryListy(id) {
    const wszyscy = id ? [] : W.pracownicyAdmin({ lista, szukaj, nieaktywni, stale: hala.kontrakt && hala.kontrakt.stale, slowniki: hala.slowniki });
    const dzial = id ? '' : (W.chipyDzialowPracownikow(wszyscy, dzialPracownikow()).find(c => c.wybrany) || {}).kod || '';
    const osoby = id ? (lista || []).filter(p => p.id === id) : W.filtrDzialu(wszyscy, dzial);   // „Drukuj identyfikatory” — ta sama lista, którą widać
    return window.PanelEtykiety.identyfikatory(osoby, hala.kontrakt);
  }

  // ------------------------------------------------------------ zdarzenia

  // Chipy części (Statystyki i RCP od 2026-12-10 nie są już „drzwiami” w Ustawieniach — są w menu i w „Więcej”).
  for (const b of document.querySelectorAll('#admin-chipy .chip')) {
    b.addEventListener('click', () => ('kodyAplikacji' in b.dataset
      ? HalaKonto.aplikacjeNaTelefon(hala, { aplikacja: 'panel', komunikat: P.komunikat })
      : przejdz(b.dataset.czesc)));
  }
  // Przejście przez próg szerokości (komputer ↔ telefon) — spis Ustawień z „Kody QR aplikacji” albo bez.
  if (window.matchMedia) {
    const mq = window.matchMedia('(max-width: 820px)');
    const zmiana = () => { if (P.narysuj) P.narysuj(); };
    if (mq.addEventListener) mq.addEventListener('change', zmiana);
  }
  // Rozwinięcie części Serwisu (także przez „Pokaż” przy alarmie) — zapamiętane na kolejne wejścia i przerysowania.
  $('admin-tresc').addEventListener('toggle', ev => {
    if (ev.target.matches && ev.target.matches('details.serwis-czesc')) serwisOtwarte[ev.target.dataset.sekcja] = ev.target.open;
    if (ev.target.id === 'serwis-kamery' && ev.target.open && P.widoki.kameryAdmin) P.widoki.kameryAdmin.rysuj($('serwis-kamery-tresc'));
  }, true);
  $('admin-tresc').addEventListener('input', ev => {
    if (ev.target.id === 'admin-szukaj') { szukaj = ev.target.value; rysuj(); }
    if (ev.target.id === 'admin-szukaj-maszyn') { szukajMaszyn = ev.target.value; rysuj(); }
  });
  $('admin-tresc').addEventListener('change', ev => {
    if (ev.target.id === 'admin-nieaktywni') { nieaktywni = ev.target.checked; rysuj(); }
    if (ev.target.id === 'admin-rodzaj-maszyn') { rodzajMaszyn = ev.target.value; rysuj(); }
  });
  $('admin-tresc').addEventListener('click', async ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'admin-dodaj') return otworzOsobe(null);
    if (b.closest('#admin-dzialy') && b.dataset.dzial !== undefined) {
      dzialWybrany = b.dataset.dzial;
      if (P.pamiec) P.pamiec.zapisz(kluczDzialu(), dzialWybrany);
      rysuj();
      return;
    }
    const akcja = b.dataset.akcja, id = (b.closest('[data-id]') || {}).dataset?.id;
    try {
      if (akcja === 'edytuj') otworzOsobe(lista.find(p => p.id === id));
      if (akcja === 'resetuj-konto') await resetujKonto(lista.find(p => p.id === id));
      if (akcja === 'odblokuj') {
        await hala.admin('POST', '/api/v1/admin/odblokuj', { pracownik: id });
        await wczytajPracownikow();
        if (czesc === 'serwis') await wczytajDostep();
      }
      if (akcja === 'otworz-kody' && P.widoki.kody) P.widoki.kody.otworz();
      if (akcja === 'odswiez-logowania') await wczytajLogowania();
      if (akcja === 'wpisz-moj-adres') await wpiszMojAdres();
      if (akcja === 'do-progow') przejdz('ustawienia');
      if (akcja === 'kopia-teraz') await kopiaTeraz();
      if (akcja === 'nowa-maszyna') otworzMaszyne();
      if (akcja === 'wczytaj-maszyny') otworzWczytywanie();
      if (akcja === 'etykiety') await przyciskEtykiet();
      if (akcja === 'drukuj-etykiety') await drukujEtykiety();
      const program = (b.closest('[data-program]') || {}).dataset?.program;
      const nazwaProgramu = program && ((polaczenia || []).find(p => p.program === program) || {}).nazwa;
      if (akcja === 'nowy-klucz') await nowyKluczProgramu(program, nazwaProgramu);
      if (akcja === 'polacz-lokalnie') {
        await hala.admin('POST', '/api/v1/admin/polaczenia', { program, akcja: 'lokalnie' });
        if (nowyKlucz && nowyKlucz.program === program) nowyKlucz = null;
        P.komunikat(`${nazwaProgramu} połączy się sam w ciągu minuty.`, 'ok');
        await wczytajPolaczenia();
      }
      if (akcja === 'wylacz-polaczenie' && await P.potwierdz(`Wyłączyć ${nazwaProgramu}?`,
        'Program przestanie pobierać konta (zostaną mu ostatnio pobrane) i nie połączy się sam od nowa. Włącza je '
        + '„Połącz na tym komputerze” albo nowy klucz.', 'Wyłącz')) {
        await hala.admin('POST', '/api/v1/admin/polaczenia', { program, akcja: 'wylacz' });
        if (nowyKlucz && nowyKlucz.program === program) nowyKlucz = null;
        await wczytajPolaczenia();
      }
      if (akcja === 'odswiez-polaczenia') await wczytajPolaczenia();
      if (akcja === 'odswiez-zegary') await wczytajZegary();
      if (akcja === 'odswiez-dostep') await wczytajDostep();
      if (akcja === 'wyslij-pages') await wyslijNaPages();
      if (akcja === 'do-serwera-gk') { przejdz('serwer_gk'); naGore(); }
      if (akcja === 'drukuj-qr-aplikacji') drukujKodyAplikacji(b.dataset.app);
      if (akcja === 'identyfikator' || akcja === 'identyfikatory') {
        const osoby = identyfikatoryListy(akcja === 'identyfikator' ? id : null);
        await window.PanelEtykiety.drukuj(osoby, osoby.length === 1 ? `Identyfikator QR ${osoby[0].nazwa}` : 'Identyfikatory QR');
      }
      if (akcja === 'kopiuj-klucz') {
        const pole = b.parentElement.querySelector('input');
        try { await navigator.clipboard.writeText(pole.value); P.komunikat('Skopiowano klucz', 'ok'); }
        catch (e) { pole.select(); P.komunikat('Klucz zaznaczony — skopiuj go (Ctrl+C).', 'uwaga'); }
      }
      if (akcja === 'maszyna') otworzMaszyne(b.dataset.kod);
      if (akcja === 'etykieta') await drukujEtykiety(b.dataset.kod);
      // Okno aplikacji (D30), nie systemowe okienko przeglądarki — ten sam wygląd co reszta pytań i nie wstrzymuje strony.
      if (akcja === 'wycofaj' && await P.potwierdz('Wycofać maszynę?', `${b.dataset.kod} — zostanie w historii awarii i przeglądów.`, 'Wycofaj'))
        await hala.zapisz('slownik.usuniety', `maszyny/${b.dataset.kod}`, { slownik: 'maszyny', klucz: b.dataset.kod });
    } catch (e) { P.komunikat(P.komunikatBledu(e), 'blad'); }
  });
  for (const okno of [$('okno-osoby'), $('okno-pozycji')]) okno.querySelector('[data-zamknij]').addEventListener('click', () => okno.close());

  hala.na('sesja', s => { if (s && s.zalogowany && jestAdmin()) setTimeout(wczytajAlarmy, 0); });   // A7: dzwonek wie o alarmie od razu po zalogowaniu
  // Po wylogowaniu lista pracowników nie może zostać w pamięci strony dla następnej osoby.
  hala.na('sesja', () => {
    lista = null; zakres = null; szukaj = ''; szukajMaszyn = ''; rodzajMaszyn = ''; polaczenia = null; nowyKlucz = null; dostepStan = null; bladDostepu = ''; bladListy = ''; bladPolaczen = '';
    kopieStan = null; alarmy = []; alarmyCzas = 0; serwisOtwarte = { dostep: null, polaczenia: false, zegary: false, kamery: false, kopie: false, tunel: false, siec: false }; etykietyOtwarte = false;
    zegary = null; bladZegarow = ''; dzialWybrany = null; dlaSerwisuOtwarte = false;
    $('admin-tresc').innerHTML = ''; delete $('admin-tresc').dataset.odcisk;
    czesc = 'konto'; naLiscie = true;          // następna osoba zaczyna od początku Ustawień, nie od części poprzedniej
    rysujAlarmy();
    $('admin-zespol').hidden = true; $('admin-zespol').textContent = '';
  });

  /* Dotknięty push alarmu huba (#administracja, adres bez zmian): od razu część, w której się go naprawia (W.alarmyAdmina → gdzie),
     nie domyślne Moje konto. Bez alarmu z miejscem (albo bez sieci) — zwykłe wejście w Ustawienia. */
  async function pokazAlarm() {
    if (!jestAdmin()) return false;
    await wczytajAlarmy();
    const a = alarmy.find(x => x.gdzie && x.gdzie.czesc);
    if (!a || $('administracja').hidden) return false;
    pokaz(a.gdzie.czesc, a.gdzie.sekcja);
    return true;
  }

  P.widoki.administracja = { rysuj, przejdz, pokazAlarm, stanEkranu: () => ({ czesc, naLiscie }) };   // stanEkranu: P29 (pamięć ekranu po F5)
})();
