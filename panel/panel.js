/* Panel Zarządczy GK — rysowanie i połączenie z hubem.

   Panel tylko CZYTA: nie wysyła żadnych zdarzeń (konto „ekran” i tak nie może).
   Całą łączność, pracę bez sieci i pamięć w urządzeniu daje hala.js; tu jest
   tylko: zaloguj → słuchaj zmian → narysuj. Co pokazać, liczy widok.js.       */

(async () => {
  'use strict';

  const W = window.PanelWidok;
  const $ = id => document.getElementById(id);
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KLUCZ_POLACZENIA = 'hala.panel.ostatnioPolaczony';
  const START = Date.now(), START_LASKA_MS = 5000;

  // D59: bhp_zgloszenie — zgłoszenia BHP liderów (lista ⛑ BHP, „Na żywo”, gong przy incydencie).
  const hala = Hala.utworz({ aplikacja: 'panel', typy: ['awaria', 'zmiana_linii', 'partia', 'alert', 'zlecenie', 'proba', 'zgloszenie', 'narzedzia', 'bhp_zgloszenie'], dni: 2 });
  // Wspólne narzędzia dla ekranów w osobnych plikach (administracja.js) — rejestrują się w Panel.widoki.
  // ik('drukuj') — ikona liniowa z gk-ikony.js przed napisem (zamiast emoji); bez załadowanego pliku nic, napis obok mówi to samo.
  const ik = (nazwa, rozmiar) => (window.GKIkony ? `<span class="ik" aria-hidden="true">${window.GKIkony.html(nazwa, rozmiar || 16)}</span>` : '');
  // Znaki statusu zostają w danych (✓ ✗ ▶ ⏳), na ekranie to ikony liniowe; ○ i – to kropka/kreska statusu — tekstem.
  const ZNAK_IKONA = { '✓': 'haczyk', '✗': 'zamknij', '▶': 'odtworz', '⏳': 'klepsydra' };
  const znakIk = (z, r) => (ZNAK_IKONA[z] && window.GKIkony ? ik(ZNAK_IKONA[z], r || 14) : esc(z));
  const Panel = window.Panel = { hala, W, $, esc, ik, widoki: {}, narysuj: () => narysuj(), komunikatBledu: e => komunikatBledu(e) };

  // localStorage bywa niedostępny (tryb prywatny) — Panel ma działać i bez niego.
  const pamiec = {
    czytaj(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    zapisz(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* bez pamięci też działa */ } },
  };
  Panel.pamiec = pamiec;            // kalendarz.js: wybrany widok (Miesiąc / Tydzień / Najbliższe dni) na osobę
  // Ścieżki „Ustawienia → …” w tekstach Panelu (11.12): na telefonie (≤ 820 px) Ustawienia leżą pod „Więcej” — Hala.sciezkaUstawien
  // w chwili wyświetlania (komunikaty, pytania, puste listy, Ustawienia → Serwer); na komputerze napis zostaje krótki.
  Panel.sciezka = t => Hala.sciezkaUstawien(t, Hala.ustawieniaPodWiecej('panel', !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches)));
  // To samo w gotowym fragmencie strony — tylko w węzłach tekstowych, żeby nie ruszać atrybutów, adresów i wartości pól.
  Panel.sciezkaWTekstach = el => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes('Ustawieni')) n.nodeValue = Panel.sciezka(n.nodeValue);
  };

  // ------------------------------------------------------------ komunikaty (toast jak w GK Trasy i pozostałych aplikacjach)

  /* Krótki komunikat na dole ekranu (wygląd w hala.css → .komunikaty). rodzaj: ok | blad | uwaga | bez rodzaju.
     Błędy wiszą dłużej. Naraz najwyżej dwa — najstarszy znika. Popover, bo okna Panelu to <dialog>
     w warstwie górnej: bez tego komunikat chowałby się pod zasłoną otwartego okna. */
  const MAKS_KOMUNIKATOW = 2;
  Panel.komunikat = (tekst, rodzaj) => {
    const pudlo = $('komunikaty');
    const el = document.createElement('div');
    el.className = 'komunikat ' + (rodzaj || '');
    el.textContent = Panel.sciezka(tekst);
    pudlo.appendChild(el);
    while (pudlo.children.length > MAKS_KOMUNIKATOW) pudlo.firstElementChild.remove();
    if (pudlo.showPopover) { try { pudlo.hidePopover(); } catch (e) { /* nie był otwarty */ } try { pudlo.showPopover(); } catch (e) { /* stara przeglądarka */ } }
    const dlugo = rodzaj === 'blad' ? 7000 : 4000;   // jak w każdej aplikacji GK: 4 s, błąd 7 s
    setTimeout(() => el.classList.add('znika'), dlugo);
    setTimeout(() => el.remove(), dlugo + 300);
  };
  const komunikat = Panel.komunikat;

  /* Pytanie tak/nie w oknie aplikacji (jak UR.potwierdz) — zamknięcie okna (Esc, Anuluj) = „nie”. */
  Panel.potwierdz = (tytul, tresc, tak) => new Promise(ok => {
    const o = $('okno-pytania');
    let wynik = false;
    $('t-okno-pytania').textContent = tytul;
    $('pytanie-tresc').textContent = Panel.sciezka(tresc);
    $('pytanie-tak').textContent = tak || 'Tak';
    $('pytanie-tak').onclick = ev => { ev.preventDefault(); wynik = true; o.close(); };
    o.addEventListener('close', () => ok(wynik), { once: true });
    o.showModal();
    $('pytanie-tak').focus();
  });

  /* Zapis, który hub ma POTWIERDZIĆ (ustawienia, godziny zmian — etap 3). hala.zapisz wraca od razu (kolejka w telefonie),
     a „Zapisane.” przy formularzu obiecywało coś, czego hub mógł nie przyjąć (zakres, uprawnienia). Czekamy, aż zdarzenia
     zejdą z kolejki (najwyżej maksMs), i patrzymy, czy nie trafiły do odrzuconych. Wynik: W.wynikZapisu. */
  Panel.zapiszWHubie = async (zapisy, maksMs) => {
    const ids = [];
    for (const [typ, obiekt, dane] of zapisy) ids.push((await hala.zapisz(typ, obiekt, dane)).id);
    const wKolejce = () => { const k = new Set(hala.stanKolejki().pozycje.map(z => z.id)); return ids.filter(id => k.has(id)).length; };
    const koniec = Date.now() + (maksMs || 8000);
    while (ids.length && wKolejce() && Date.now() < koniec) {
      await hala.synchronizuj();
      if (wKolejce()) await new Promise(r => setTimeout(r, 300));
    }
    const odrzucone = ids.length ? (await hala.odrzucone()).filter(o => ids.includes(o.id)) : [];
    return { zmian: ids.length, czeka: wKolejce(), odrzucone };
  };

  let widokAktywny = 'na-zywo';
  let ostatnioPolaczony = +pamiec.czytaj(KLUCZ_POLACZENIA) || null;

  // ------------------------------------------------------------ logowanie

  function pokazSesje() {
    const z = hala.zalogowany();
    $('logowanie').hidden = z;
    $('aplikacja').hidden = !z;
    const ekran = !!(hala.pracownik && (hala.pracownik.role || []).includes('ekran'));
    document.body.classList.toggle('tryb-ekran', z && ekran);
    // D64: w nagłówku sama ikona konta (STYL-GK §3) — imię tylko w menu na komputerze.
    $('menu-kto').textContent = z && hala.pracownik ? hala.pracownik.nazwa : '';
    // 2026-11-23: nagłówek menu = imię i nazwisko, nazwa roli, STAŁA nazwa programu „Panel Zarządczy GK” (bez wariantów zależnych od roli).
    const rola = z ? Hala.nazwaRoliMenu(hala.pracownik, hala.kontrakt, 'panel') : '';
    if ($('menu-rola').textContent !== rola) $('menu-rola').textContent = rola;
    // Zapis tylko tam, gdzie kontrakt pozwala roli (konto ekranu i kierownik KJ nie zgłaszają awarii).
    $('menu-awaria').hidden = !(z && mozeWyslac('awaria.zgloszona'));
    // „+ Nowe” (2026-12-10): to samo menu w Zadaniach (każda zakładka) i na Pulpicie — wybory wg dzisiejszych praw (ustawNowe).
    ustawNowe(z);
    // Ustawienia (dawna Administracja, 2026-12-10): każda osoba z kontem ma tu co najmniej „Moje konto”; konto ekranu — nic (W.czesciAdministracji).
    const czesciAdm = z ? W.czesciAdministracji(Panel.dostepAdministracji()) : [];
    $('menu-administracja').hidden = !czesciAdm.length;
    if (z) requestAnimationFrame(dopasujMenu);        // liczba pozycji zależy od roli — mierzymy po ich pokazaniu
    rysujPasek(hala.polaczenie);
    // Statystyki → Eksport (14.12): okno Eksport i pod nim „Zestawienia” (D32, te same pliki co dawne „Do Excela”) — rysowane raz na sesję,
    // nie co 20 s (zamykałoby kalendarz w trakcie wyboru daty); tylko Prezes, Menedżer i Kierownik zakładu; po wylogowaniu znika.
    if (window.PanelEksport && z) PanelEksport.rysuj($('eksport-okno'), hala, { komunikat, zestawienia: $('eksport-raporty') });
    else { $('eksport-okno').innerHTML = ''; $('eksport-raporty').innerHTML = ''; }
    rysujPobieranieRaportow(z);
    if (z) { pokazAnalityke(); przywrocEkran(); narysuj(); trzymajEkranWlaczony(ekran); rysujDzwiek(); obsluzAdres(); HalaKonto.synchronizujWyglad(hala); }
    else {
      znaneAlarmy = null;
      HalaKonto.synchronizujWyglad(hala);   // ekran logowania w wyglądzie urządzenia, nie ostatniej osoby (recenzja 11.12, R2)
      // P29: po wylogowaniu (i przy ekranie logowania) zapamiętany ekran znika — następne logowanie zaczyna od Pulpitu, jak dotąd.
      try { sessionStorage.removeItem(KLUCZ_EKRANU); } catch (e) { /* bez pamięci */ }
      // Noc 20.12: strona (i ramka powłoki) zostaje po wylogowaniu, więc następna osoba dostawała w pamięci ekran poprzedniej
      // (Zadania → Kalendarz, „Więcej”). Po wylogowaniu przywracamy od nowa — bez zapisu zaczyna od Pulpitu (przywrocEkran).
      ekranPrzywrocony = false;
      // Fokus tylko z myszą (czytnik kart przy komputerze) — na telefonie wyskoczyłaby klawiatura na pół ekranu.
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) setTimeout(() => $('identyfikator').focus(), 0);
    }
  }

  // Zasady w widok.js (W.tekstBledu — testowane): sieć → instrukcja, błąd z telefonu → jego polski tekst.
  function komunikatBledu(e) { return W.tekstBledu(e); }

  /* Logowanie identyfikatorem i hasłem (D24, D43; od 2026-11-26 bez PIN-u): identyfikator to kod z karty (czytnik „pisze”
     go jak klawiatura i kończy Enterem) albo login — konto monitora w biurze nie ma karty. Enter z czytnika przenosi do
     drugiego pola, zamiast wysyłać pusty sekret. Drugie pole: zawsze „Hasło” (konto.js → poleLogowania). */
  // Bez przełącznika „Zaloguj PIN-em/hasłem” — PIN-ów nie ma od 26.11, a elementu #przelacz-sekret w stronie już nie ma.
  const poleSekretu = HalaKonto.poleLogowania({ hala, ident: $('identyfikator'), sekret: $('pin'), etykieta: $('pin-etykieta') });
  $('formularz-logowania').addEventListener('submit', async ev => {
    ev.preventDefault();
    const ident = $('identyfikator').value.trim();
    const pin = $('pin').value.trim();
    if (ident && !pin) { $('pin').focus(); return; }
    if (!ident) {          // STYL-GK §2: to samo zdanie co w hubie i w GK Trasy / GK Flota
      $('blad-logowania').textContent = 'Wpisz imię i nazwisko oraz hasło.'; $('blad-logowania').hidden = false;
      $('identyfikator').focus(); return;
    }
    const blad = $('blad-logowania');
    blad.hidden = true;
    const przycisk = ev.target.querySelector('button[type="submit"]');
    przycisk.disabled = true;
    try {
      await HalaKonto.zaloguj(hala, { identyfikator: ident, pin }, { komunikat });
      $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez();
      pokazSesje();
    } catch (e) {
      // Hub przyjął sekret, a potknęło się dopiero wczytywanie stanu (sieć mrugnęła): sesja jest,
      // a resztę dociągnie synchronizacja w tle — nie trzymamy kierownika na ekranie logowania.
      if (hala.zalogowany()) { $('identyfikator').value = ''; $('pin').value = ''; poleSekretu.odswiez(); pokazSesje(); return; }
      blad.textContent = komunikatBledu(e);
      blad.hidden = false;
      $('pin').value = '';
      // Wpisany dawny PIN („Logowanie PIN-em wyłączone”) — hala.js zapomniał znacznik; pole zostaje polem hasła.
      if (e && e.powod === 'wymagane_haslo') poleSekretu.haslo();
      $('pin').focus();
    } finally {
      przycisk.disabled = false;
    }
  });

  /* Wyloguj: stopka menu (komputer, jak w GK Trasy), Ustawienia → Moje konto i okno Personalizacji monitora (konto ekranu). Zapisy, które jeszcze czekają, nie
     przepadają — wyślą się po ponownym zalogowaniu tej osoby — ale trzeba o nich powiedzieć (jak w UR, KJ, Liderze). */
  async function wyloguj() {
    const ekran = document.body.classList.contains('tryb-ekran');
    const k = hala.stanKolejki().moje;
    if (k && !(await Panel.potwierdz('Wylogować?', `Czeka na wysłanie: ${k}. Wyślą się, gdy znowu zalogujesz się na tym urządzeniu.`, 'Wyloguj'))) return;
    if (!k && ekran && !(await Panel.potwierdz('Wylogować ekran?', 'Trzeba będzie wpisać imię i nazwisko konta ekranu i hasło ponownie.', 'Wyloguj'))) return;
    const okno = document.getElementById('hala-okno-personalizacji');
    if (okno && okno.open) okno.close();
    await hala.wyloguj();
    if (blokada) blokada.release().catch(() => {});   // następna osoba (kierownik na tablecie) nie potrzebuje wiecznego ekranu
    pokazSesje();
  }
  $('menu-wyloguj').addEventListener('click', wyloguj);
  Panel.wyloguj = () => wyloguj();      // Ustawienia → Moje konto (administracja.js)

  // ------------------------------------------------------------ nazwy powiadomień i „Personalizacja” (paleta w pasku)

  const NAZWY_TYPOW = {
    'awaria.zgloszona': 'Zgłoszenie awarii', 'zlecenie.utworzone': 'Nowe zadanie', 'zlecenie.zamkniete': 'Odbiór zadania',
    'zlecenie.zwrocone': 'Zwrot zadania', 'zlecenie.anulowane': 'Odwołanie zadania', 'zlecenie.wykonane': 'Wykonanie zadania',
    'zlecenie.cofniete': 'Cofnięcie czynności na zadaniu',
    'zlecenie.zatwierdzone_automatycznie': 'Zatwierdzenie automatyczne', 'zlecenie.pozycja_odebrana': 'Odbiór pozycji zadania cyklicznego', 'zlecenie.pozycja_zwrocona': 'Zwrot pozycji zadania cyklicznego',
    'slownik.zapisany': 'Zmiana w administracji', 'slownik.usuniety': 'Usunięcie w administracji',
  };
  function nazwaTypu(typ) {
    if (NAZWY_TYPOW[typ]) return NAZWY_TYPOW[typ];
    const spec = hala.kontrakt && hala.kontrakt.zdarzenia[typ];
    return (spec && spec.opis) ? spec.opis.split(/[.—(]/)[0].trim() : typ;
  }
  Panel.nazwaTypu = nazwaTypu;

  /* „Personalizacja” w nagłówku (decyzja właściciela 10.12, wieczór; do 10.12 „Konto”) — JEDEN przycisk z Liderem, UR i KJ
     (../wspolne/konto.js → HalaKonto.przyciskPersonalizacji): motyw firmowy, Jak w systemie / Jasny / Ciemny i wielkość tekstu zapisane na
     koncie (motyw.js z data-personalizacja="panel", hub /api/v1/konto/wyglad) — na komputerze i na telefonie. Konto (Zmień hasło, Wyloguj,
     zapisy czekające — żółty pasek) — Ustawienia → Moje konto (HalaKonto.sekcjaKonta). Monitor w biurze (konto ekranu): okno ma tylko tryb
     tego urządzenia i „Wyloguj” (wąskie menu monitora nie ma stopki; recenzja 11.12, R5). */
  HalaKonto.przyciskPersonalizacji($('konto'), hala, { aplikacja: 'panel', komunikat, wyloguj });
  HalaKonto.pilnujWygladu(hala);
  HalaKonto.pasekCzeka(hala, { komunikat });          // 14.12: bez „Nie wysłane: N” (odrzuconych zapisów nie pokazujemy)
  // Instrukcja: krótka strona obok Panelu (instrukcja.html) — telefon z Pages nie ma Instrukcja.pdf z folderu programu. Dla każdej roli, też ekranu.
  HalaKonto.stopkaMenu(hala, { aplikacja: 'panel', instrukcja: 'instrukcja.html' });
  // Telefon: Kody QR aplikacji, Instrukcja i wersja na dole „Więcej” (STYL-GK §8; do 10.12 na dole listy Administracji).
  HalaKonto.stopkaWiecej($('wiecej-stopka'), hala, { aplikacja: 'panel', instrukcja: 'instrukcja.html', kody: true, klasa: 'przycisk admin-drzwi-przycisk', ikona: 16 });
  // 21.12 (właściciel): „Kody QR aplikacji” na samej górze „Więcej” (na wierzchu), nad listą ekranów; Instrukcja i Wyloguj zostają na dole.
  const kodyQr = $('wiecej-stopka').querySelector('[data-aplikacje]');
  if (kodyQr) $('wiecej-kody').appendChild(kodyQr);
  $('wiecej-kody').hidden = !kodyQr;
  // A6 (audyt 11.12): „Wyloguj” na dole „Więcej”, nad wersją — jak w Panelu SP; na komputerze jest w stopce menu po lewej.
  $('wiecej-stopka').querySelector('[data-wersja]').insertAdjacentHTML('beforebegin',
    `<button type="button" class="przycisk admin-drzwi-przycisk" id="wiecej-wyloguj">${ik('wyloguj', 16)}Wyloguj</button>`);
  $('wiecej-wyloguj').addEventListener('click', wyloguj);

  /* Odrzucone przez hub: nic nie znika samo — kierownik czyta powód i sam usuwa z listy (KONTRAKT §5.2). Osobne okno
     (jak „Odrzucone” w Liderze) — „Moje konto” ma tylko przycisk „Odrzucone przez hub: N”. */
  async function rysujOdrzucone() {
    const lista = await hala.odrzucone();
    const zdjecia = await hala.odrzuconePliki();
    $('lista-odrzuconych').innerHTML = (lista.length ? `<p class="slaby">„Spróbuj ponownie” wysyła zapis jeszcze raz; jeśli powód mówi o błędzie w treści — wprowadź go poprawnie i usuń ten z listy.</p>
      <ul class="lista-odrzuconych">${lista.map(o => `<li><b>${esc(nazwaTypu(o.zd.typ))}</b> <span class="slaby">${esc(W.dataKrotka(o.zd.czas))} ${esc(W.godzina(o.zd.czas))}</span>
        <div class="blad">${esc(o.powod)}</div>
        ${HalaKolejkaUI.przyciskPonow(o.id)} <button type="button" class="maly" data-usun-odrzucone="${esc(o.id)}">Usuń z listy</button></li>`).join('')}</ul>` : '')
      + HalaKolejkaUI.zdjeciaHtml(zdjecia) || '<p class="pusto">Brak niewysłanych zapisów. Wszystko dotarło.</p>';
  }
  HalaKolejkaUI.podlacz($('lista-odrzuconych'), hala, { odswiez: () => rysujOdrzucone(), komunikat });
  async function pokazOdrzucone() {
    await rysujOdrzucone();
    if (!$('okno-odrzucone').open) $('okno-odrzucone').showModal();
  }
  $('lista-odrzuconych').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-usun-odrzucone]');
    if (!b) return;
    await hala.usunOdrzucone(b.dataset.usunOdrzucone);
    rysujOdrzucone();
  });

  // ------------------------------------------------------------ zakładki

  // Podpis pozycji menu także w title — na monitorze (konto ekranu) menu pokazuje same ikony.
  // Na wąskim telefonie podpisy bywają schowane (dopasujMenu) — nazwa pozycji zostaje dla czytnika ekranu w aria-label.
  for (const b of document.querySelectorAll('.zakladki > button')) {
    if (!b.title) b.title = b.textContent.trim();
    if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', b.title);
  }

  /* Dolny pasek na telefonie (szlif UI 2026-10-12): podpisy 13 px. Gdy którykolwiek się nie mieści (7 pozycji na 390 px —
     „Administracja”, „Wskaźniki”), same ikony we WSZYSTKICH pozycjach — równy pasek zamiast uciętych słów. Mierzymy, a nie
     zgadujemy progu: krój (Roboto, SF, Segoe) i liczba pozycji (rola) zmieniają szerokość podpisów. */
  function dopasujMenu() {
    const nav = document.querySelector('.zakladki');
    nav.classList.remove('same-ikony');
    if (!window.matchMedia('(max-width: 820px)').matches) return;
    const ciasno = [...nav.querySelectorAll(':scope > button:not([hidden])')].some(b => b.scrollWidth > b.clientWidth + 1);
    nav.classList.toggle('same-ikony', ciasno);
  }
  window.addEventListener('resize', dopasujMenu);

  /* Kto co widzi w Ustawieniach (dawna Administracja; W.czesciAdministracji). */
  Panel.dostepAdministracji = () => {
    const role = (hala.pracownik && hala.pracownik.role) || [];
    const zapisUrlopow = (((hala.kontrakt || {}).slowniki || {}).urlopy || {}).zapis || [];
    // R10 (2026-11-09): „Maszyny” (kod, nazwa, etykieta QR) ma każdy, komu kontrakt pozwala zapisywać ten słownik — kierownik
    // zakładu i admin (hub od początku to dopuszczał; ekran dawał tylko adminowi).
    const zapisMaszyn = (((hala.kontrakt || {}).slowniki || {}).maszyny || {}).zapis || [];
    const kierownikLubAdmin = role.some(r => r === 'kierownik' || r === 'admin');
    return { admin: role.includes('admin'), zespol: HalaZespol.zarzadzaKontami(role, (hala.kontrakt || {}).stale),
             urlopy: role.some(r => zapisUrlopow.includes(r)),
             maszyny: role.some(r => zapisMaszyn.includes(r)),
             plan: W.obslugujeZmianyWgDni(hala.kontrakt) && role.some(r => ((((hala.kontrakt || {}).slowniki || {}).plan_zmian || {}).zapis || []).includes(r)),
             // kody.dostepne(): kierownik albo administrator; analityka (Role i uprawnienia): to samo grono.
             kody: kierownikLubAdmin, analityka: kierownikLubAdmin, rcp: kierownikLubAdmin,
             // 14.12 (właściciel): cicha karta „Odrzucone zapisy” — Prezes, Menedżer, Kierownik zakładu (hub: 403 dla reszty).
             odrzucone: role.some(r => r === 'kierownik' || r === 'admin' || r === 'prezes'),
             // Wydanie 6 (właściciel 17.12): pełna tabela „Role i uprawnienia” — Menedżer, Kierownik zakładu i Prezes (hub: /api/v1/role/macierz).
             // R7 (właściciel 18.12): Lider UR i Kierownik KJ — tabela swojego działu (role.js zawęża kolumny, hub — opisy).
             // Noc 19/20.12: także Lider Magazynu (tabela Magazynu; wcześniej hub dawał 403).
             tabelaRol: role.some(r => r === 'kierownik' || r === 'admin' || r === 'prezes' || r === 'kierownik_ur' || r === 'kierownik_kj' || r === 'kierownik_mag'),
             // Ustawienia → Moje konto (2026-12-10): każdy zalogowany oprócz konta ekranu (monitor tylko czyta — decyzja 8).
             konto: !!hala.pracownik && !(role.length === 1 && role[0] === 'ekran') };
  };

  // Statystyki (kod 'wyniki') zawierają od 2026-12-10 dawne Raporty (zakładka „Raporty” w środku), „Więcej” jest tylko na telefonie.
  const WIDOKI = ['na-zywo', 'zlecenia', 'wyniki', 'rcp', 'kamery', 'administracja', 'wiecej'];
  for (const b of document.querySelectorAll('.zakladki button[data-widok]')) {
    b.addEventListener('click', () => {
      widokAktywny = b.dataset.widok;
      for (const x of document.querySelectorAll('.zakladki button[data-widok]')) x.setAttribute('aria-selected', String(x === b));
      for (const w of WIDOKI) $(w).hidden = widokAktywny !== w;
      Panel.zapamietajEkran();                                                    // P29
      narysuj();
    });
  }

  /* „Więcej” (telefon, STYL-GK §8: Pulpit, Zadania, Awaria, Więcej): pozycje menu z klasą .w-wiecej, które ta osoba ma (Statystyki, RCP,
     Ustawienia) — te same przyciski co menu po lewej na komputerze, rysowane z menu (jedno źródło nazw, ikon i uprawnień). Bez żadnej
     pozycji (konto ekranu) „Więcej” znika. Otwarty ekran z tej listy podświetla „Więcej” (panel.css). */
  function rysujWiecej() {
    const pozycje = [...document.querySelectorAll('.zakladki > button.w-wiecej[data-widok]')].filter(b => !b.hidden);
    // Noc 20.12 (jak UR i KJ, decyzja właściciela 20.12): w ramce powłoki GK Produkcja KPI, RCP, Kamery i Ustawienia stoją w menu
    // powłoki — lista „Więcej” ich nie powtarza (okno 821–1060 px: ramka < 821 px, a menu po lewej). Kody QR, Instrukcja, Wyloguj zostają.
    const wPowloce = document.documentElement.classList.contains('gk-powloka-menu');
    const lista = W.pozycjeWiecej(pozycje, wPowloce);
    const odcisk = (wPowloce ? 'powloka:' : '') + lista.map(b => b.dataset.widok).join();
    if ($('wiecej-lista').dataset.odcisk !== odcisk) {
      $('wiecej-lista').dataset.odcisk = odcisk;
      $('wiecej-lista').innerHTML = lista.map(b => `<button type="button" class="admin-drzwi-przycisk" data-do-widoku="${esc(b.dataset.widok)}">${
        ik((b.querySelector('[data-ikona]') || { dataset: {} }).dataset.ikona || 'wiecej')}${esc(b.textContent.trim())}</button>`).join('');
    }
    $('menu-wiecej').hidden = !pozycje.length;
    if (!pozycje.length && widokAktywny === 'wiecej') { const n = document.querySelector('.zakladki [data-widok="na-zywo"]'); if (n) n.click(); }
  }
  /* „Więcej” jest tylko na telefonie (≤ 820 px, jak w hala.css). Poszerzone okno albo obrócony tablet z otwartym „Więcej” — Pulpit
     (na komputerze nie ma pozycji menu, która by świeciła; te same pozycje są w menu po lewej). */
  const naTelefonie = window.matchMedia ? window.matchMedia('(max-width: 820px)') : { matches: true };
  const bezWiecejNaKomputerze = () => {
    if (widokAktywny !== 'wiecej' || naTelefonie.matches) return;
    const n = document.querySelector('.zakladki [data-widok="na-zywo"]');
    if (n) n.click();
  };
  if (naTelefonie.addEventListener) naTelefonie.addEventListener('change', bezWiecejNaKomputerze);
  $('wiecej-lista').addEventListener('click', ev => {
    const b = ev.target.closest('[data-do-widoku]');
    const t = b && document.querySelector(`.zakladki [data-widok="${b.dataset.doWidoku}"]`);
    if (t) t.click();
  });

  Panel.pokazOdrzucone = () => pokazOdrzucone();
  /* Statystyki (wykresy, KPI, raporty, pliki) i RCP — kierownik zakładu, administrator i Prezes (wgląd); serwer też odmawia
     (pliki CSV → 403). Kierownik działu ma Statystyki tylko swojego działu: Wyniki zadań, a Lider UR też Awarie, Kierownik KJ — Jakość
     (R3 11.12; wyniki-widok.js, serwer zawęża GET /api/v1/panel/wskazniki do działu). */
  function pokazAnalityke() {
    // 1.44.0: Prezes też (wgląd); RCP ma u niego tylko podgląd (rcp.js), serwer odmawia zapisów.
    const ok = !!(hala.pracownik && ((hala.pracownik.role || []).some(r => r === 'kierownik' || r === 'admin') || Hala.jestPrezesem(hala.pracownik.role)));
    const trcp = document.querySelector('.zakladki [data-widok="rcp"]');   // RCP: ta sama grupa ról (serwer: /api/v1/panel/rcp/… kierownik i admin)
    if (trcp) trcp.hidden = !ok;
    // Wyniki (D98, od 2026-12-10 z dawnymi Wskaźnikami): ta grupa ról + kierownik działu (swój dział, bez Jakości i Awarii) — HalaWyniki.dostep.
    const wyniki = ok || (!!hala.pracownik && HalaWyniki.dostep(hala.pracownik.role, (hala.kontrakt || {}).stale).tryb === 'zarzad');
    const tw = document.querySelector('.zakladki [data-widok="wyniki"]');
    if (tw) tw.hidden = !wyniki;
    if (!wyniki && widokAktywny === 'wyniki') { const n = document.querySelector('.zakladki [data-widok="na-zywo"]'); if (n) n.click(); }
    if (!ok && widokAktywny === 'rcp') { const n = document.querySelector('.zakladki [data-widok="na-zywo"]'); if (n) n.click(); }
    // Kamery (2026-12-14): ta sama grupa ról co RCP — Prezes i Menedżer widzą wszystkie włączone kamery, Kierownik zakładu kamery „Panel GK”
    // (serwer: gk_kamery.widzi, 403 dla innych).
    const tk = document.querySelector('.zakladki [data-widok="kamery"]');
    if (tk) tk.hidden = !ok;
    if (!ok && widokAktywny === 'kamery') { const n = document.querySelector('.zakladki [data-widok="na-zywo"]'); if (n) n.click(); }
    rysujWiecej();
  }
  /* Właściciel 2026-11-26: chipu „Nie wysłane” w Administracji (i plakietki z liczbą na jej pozycji w pasku) już nie ma — niewysłane zapisy
     pokazuje pasek połączenia („Odrzucone: N — dotknij”, to samo okno: Panel.pokazOdrzucone) i żółty pasek. Zostaje sam pokazAnalityke
     (wołany przy zalogowaniu i przy zmianie roli — role nie zmieniają się na każde zdarzenie strumienia). */

  function mozeWyslac(typ) {
    const spec = hala.kontrakt && hala.kontrakt.zdarzenia[typ];
    const role = (hala.pracownik && hala.pracownik.role) || [];
    return !!spec && !role.every(r => r === 'ekran') && (role.includes('admin') || role.some(r => (spec.role || []).includes(r)));
  }

  // ------------------------------------------------------------ rysowanie

  function dane() {
    return {
      teraz: hala.teraz(),
      zmiana: hala.zmianaTeraz(),
      slowniki: hala.slowniki,
      pracownicy: hala.pracownicy,
      stale: (hala.kontrakt && hala.kontrakt.stale) || null,
    };
  }

  // A5 (audyt 11.12): na telefonie „Zmiana I · do 14:00” (.zm-do), na komputerze pełne godziny (.zm-godziny) — hala.css.
  function rysujNaglowek(d) {
    const z = W.opisBiezacejZmiany(d.zmiana, d.teraz);
    $('zmiana').innerHTML = z
      ? `<b>${esc(z.nazwa)}</b> <span class="zm-godziny">${esc(z.od)}–${esc(z.do)}</span><span class="zm-do"> · do ${esc(z.do)}</span> <span class="slaby">${z.pozaPlanem ? 'Poza planem zakładu' : `zostało ${esc(Hala.formatCzasu(z.zostaloMs))}`}</span>`
      : '<span class="slaby">Poza zmianą</span>';                // D64: ten sam tekst co Lider, UR i KJ
    $('zegar').textContent = W.godzina(d.teraz);
  }

  // Czy rozwinięte „Do odbioru” w karcie obchodu (klucz karty → true = rozwinięte); domyślnie ZWINIĘTE (właściciel 2026-11-18: Awarie i Jakość nie spadają pod ekran), wybór przeżywa przerysowania.
  const odbiorKarty = new Map();
  $('kafelki').addEventListener('toggle', ev => {
    const det = ev.target.closest && ev.target.closest('details.kafelek-odbior');
    if (!det) return;
    odbiorKarty.set(det.dataset.klucz, det.open);
    const kar = det.closest('.kafelek');
    kar.classList.toggle('odbior-otwarty', !!kar.querySelector('details.kafelek-odbior[open]'));
  }, true);
  /* Podgląd WSZYSTKICH pozycji w karcie obchodu (właściciel 2026-11-18): klik w kartę (albo przycisk „Wszystkie pozycje”, albo „+N więcej”)
     rozwija listę z dowodami zrobionych pozycji — jeszcze przed oddaniem checklisty. Domyślnie zwinięte, stan przeżywa przerysowania
     (klucz karty → true), rozwinięta karta zajmuje cały rząd. Tylko odczyt (bez Odbierz/Zwróć); lista rysowana dopiero po rozwinięciu. */
  const pozycjeKarty = new Map();
  // Odbierz / Zwróć przy ZROBIONEJ pozycji w rozwiniętej karcie, także gdy checklista nie jest jeszcze oddana (właściciel 2026-11-18).
  // Hub musi przyjmować pozycja_odebrana / pozycja_zwrocona dla otwartych checklist — bez tego zapis zostanie odrzucony (komunikat). Wyłącznik:
  const ODBIOR_POZYCJI_W_KARCIE = true;
  // Filtr pozycji w rozwiniętej karcie (Wszystkie / Do zrobienia / Spóźnione / Zrobione / Pominięte) — klucz karty → kod; bez pamięci w urządzeniu.
  const filtrPozycjiKarty = new Map();
  $('kafelki').addEventListener('click', ev => {
    const b = ev.target.closest('[data-karta-filtr]');
    const karta = b && b.closest('.kafelek[data-klucz]');
    if (!karta) return;
    filtrPozycjiKarty.set(karta.dataset.klucz, b.dataset.kartaFiltr);
    narysuj();
  });
  $('kafelki').addEventListener('click', ev => {
    const karta = ev.target.closest('.kafelek[data-klucz]');
    if (!karta || !karta.querySelector('[data-karta-pozycje]')) return;
    // Klik w coś interaktywnego (przyciski wierszy „Do odbioru”, miniatury, rozwijane części) działa po swojemu; przełącza tylko sam przycisk i reszta karty.
    if (ev.target.closest('button, a, summary, details, input, select, textarea, [data-zdjecie], .karta-pozycje') && !ev.target.closest('[data-karta-pozycje]')) return;
    pozycjeKarty.set(karta.dataset.klucz, pozycjeKarty.get(karta.dataset.klucz) !== true);
    narysuj();
  });
  $('kafelki').addEventListener('click', obsluzKlikZlecenia);
  let wKartach = new Set();
  /* zlecenia — lista z hala.obiekty('zlecenie') policzona RAZ w narysuj: hala.obiekty przechodzi całą pamięć i sortuje przy każdym
     wywołaniu, a karty pytały o nią dwa razy na kartę (audyt kodu 2026-11-30, P4). */
  function rysujKafelki(d, awarie, zlecenia) {
    // Jedna karta na każdą checklistę (tytuł = nazwa checklisty, podpis = dział): mistrz, lider (linie), brygadzista SP, UR, KJ (W.obchodyKarty).
    const karty = W.obchodyKarty({
      slowniki: d.slowniki, pracownicy: d.pracownicy, zmiana: d.zmiana, teraz: d.teraz, stale: d.stale,
      prog: hala.ustawienie('prog_zolty_min', 30), awarie, ja: hala.pracownik,
      zmianaLinii: klucz => hala.obiekt('zmiana_linii', klucz), zlecenia,
    });
    // D87: odbiór checklisty bieżącej zmiany jest w karcie obchodu (nie w osobnej sekcji Pulpitu). Roli bez prawa odbioru
    // (konto ekranu, lider…) karta wygląda jak dotąd.
    const mozeOdbierac = mozeWyslac('zlecenie.zamkniete');
    const odbiory = new Map(), podglady = new Map();
    for (const k of karty) {
      if (mozeOdbierac) {
        const pg = W.pozycjeObchodu({ zlecenia, zmiana: W.zmianaKarty(d.zmiana, k.dzial, d.slowniki, d.teraz), linia: k.linia, dzial: k.dzial || 'produkcja', zlecenieId: k.zlecenieId,
                                      slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, ja: hala.pracownik });
        if (pg.length) podglady.set(k.klucz, pg);
      }
      const w = mozeOdbierac ? W.odbiorObchodu({ zlecenia, zmiana: W.zmianaKarty(d.zmiana, k.dzial, d.slowniki, d.teraz), linia: k.linia, dzial: k.dzial || 'produkcja', zlecenieId: k.zlecenieId,
                                                slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, ja: hala.pracownik }) : [];
      if (w.length) odbiory.set(k.klucz, w);
    }
    // Karencja D88 (właściciel 2026-11-17): przez 15 min po końcu zmiany obok kart bieżącej stoją karty POPRZEDNIEJ zmiany z odbiorem
    // („Zmiana II — jeszcze 7 min na odbiór”); po karencji znikają, a serwer zatwierdza zlecenia sam. Karta tylko, gdy coś czeka.
    // D104: Magazyn ma własne zmiany — jego karencja i „poprzednia zmiana” liczą się z jego godzin; reszta zakładu jak dotąd.
    const dzialyWlasne = (Hala.DZIALY_Z_WLASNYMI_ZMIANAMI || []).filter(x => Hala.zmianyDzialu(d.slowniki, x));
    const kartyKarencji = [];
    const widziane = new Set();
    const grupy = [{ dzial: null, zmiana: d.zmiana }].concat(dzialyWlasne.map(x => ({ dzial: x, zmiana: W.zmianaKarty(d.zmiana, x, d.slowniki, d.teraz) })));
    for (const g of grupy) {
      const karencja = mozeOdbierac ? W.zmianaWKarencji({ zmiana: g.zmiana, slowniki: d.slowniki, stale: d.stale, teraz: d.teraz, dzial: g.dzial }) : null;
      if (!karencja) continue;
      // Po karencji też karta na checklistę: tytuł = nazwa checklisty, podpis działu (jak karty bieżącej zmiany).
      const zrodla = W.DZIALY_OBCHODOW.filter(([dzial]) => g.dzial ? dzial === g.dzial : !dzialyWlasne.includes(dzial))
        .map(([dzial, , podpis]) => ({ dzial, linia: null, podpis, klucz: dzial }))
        .concat(g.dzial ? [] : karty.filter(k => k.dzial === 'produkcja').map(k => ({ dzial: 'produkcja', linia: k.linia, podpis: k.podpis, klucz: `produkcja/${k.linia}` })));
      for (const k of zrodla) {
        const w = W.odbiorObchodu({ zlecenia, zmiana: karencja.zmiana, linia: k.linia, dzial: k.dzial,
                                    slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, ja: hala.pracownik });
        for (const z of w) {
          if (widziane.has(z.id)) continue;
          widziane.add(z.id);
          kartyKarencji.push({ klucz: `karencja/${karencja.zmiana.id}/${z.id}`, naglowek: z.tytul || 'Zadanie cykliczne', podpis: k.podpis, napis: karencja.napis, wiersze: [z] });
        }
      }
    }
    zlecBufor = new Map([].concat(...odbiory.values(), ...kartyKarencji.map(k => k.wiersze)).map(z => [z.id, z]));        // okno szczegółów pozycji czyta stąd
    // Checklisty widoczne w kartach (otwarte i do odbioru) nie powtarzają się w kartach zleceń działów (rysujBiezace).
    wKartach = new Set([...karty.map(k => k.zlecenieId), ...zlecBufor.keys()].filter(Boolean));
    if (okPoz.open) rysujPozycje();
    const kartaKarencji = k => `<article class="kafelek kolor-zolty ma-odbior karencja${odbiorKarty.get(k.klucz) === true ? ' odbior-otwarty' : ''}" data-klucz="${esc(k.klucz)}">
        <header><h3>${esc(k.naglowek)}</h3><span class="znacznik uwaga">Poprzednia zmiana</span></header>
        ${k.podpis ? `<div class="podpis-karty slaby">${esc(k.podpis)}</div>` : ''}
        <div class="stan-zmiany">${esc(k.napis)}</div>
        <details class="kafelek-odbior" data-klucz="${esc(k.klucz)}"${odbiorKarty.get(k.klucz) === true ? ' open' : ''}><summary>Do odbioru <span class="znacznik uwaga">${k.wiersze.length}</span></summary>
          <div class="lista">${k.wiersze.map(wierszZlecenia).join('')}</div></details>
      </article>`;
    // Filtry sekcji (dział, linia, „tylko spóźnione”; osoba i rodzaj „Zlecenie” ukrywają karty checklist) dotyczą kart checklist
    // tak samo jak kart zleceń. Właściciel 2026-11-27 (P4): kafelek „Opóźnione checklisty” liczy TE SAME karty, które widać pod nim
    // (wcześniej cały zakład — lider UR widział „3”, a pod spodem pustą listę). Monitor nie ma filtrów — liczy wszystkie.
    const kartaPasuje = k => {
      if (document.body.classList.contains('tryb-ekran')) return true;      // monitor nie ma filtrów — pokazuje wszystkie karty
      const dz = biezaceDzial(), moje = mojeDzialy() || [];
      if (dz === W.MOJE_DZIALY ? !moje.includes(k.dzial || 'produkcja') : (dz && (k.dzial || 'produkcja') !== dz)) return false;
      if (biezace.linia && k.linia !== biezace.linia) return false;
      if (biezace.osoba || biezace.maszyna || biezace.rodzaj === 'zlecenie') return false;
      return !biezace.spoznione || k.opoznione.length > 0;
    };
    $('kafelki').innerHTML = karty.filter(kartaPasuje).map(k => {
      const proc = k.wszystkie ? Math.round(k.zrobione * 100 / k.wszystkie) : 0;
      const stan = k.zamknieta ? 'Raport wysłany' : k.wykonanie && k.wykonanie.tekst ? k.wykonanie.tekst : k.wirtualna ? 'Nie otwarta' : (k.lider || 'Otwarta');
      const pod = podglady.get(k.klucz) || [], podOtwarty = pod.length > 0 && pozycjeKarty.get(k.klucz) === true;
      const opoz = k.opoznione.slice(0, 3).map(p => `<li>${esc(p.godz)} ${esc(p.nazwa)}</li>`).join('')
        + (k.opoznione.length > 3 ? `<li>${pod.length ? `<button type="button" class="link-wiecej" data-karta-pozycje aria-expanded="${podOtwarty}" aria-controls="pk-${esc(k.klucz)}">+${k.opoznione.length - 3} więcej</button>` : `+${k.opoznione.length - 3} więcej`}</li>` : '');
      const podZrobione = pod.reduce((n, z) => n + z.pozycje.filter(p => p.stan !== 'czeka').length, 0), podWszystkie = pod.reduce((n, z) => n + z.pozycje.length, 0);
      // Właściciel 2026-12-07: karta checklisty nie mówi o awariach („Stoi: N”, „Awarie: N”) — wystarczy sekcja „Awarie” na dole Pulpitu
      // (myliło: plakietka przy checkliście wyglądała jak stan checklisty). Liczby awarii linii zostają w danych karty (W.obchodyKarty).
      const odb = odbiory.get(k.klucz) || [], odbOtwarty = odb.length && odbiorKarty.get(k.klucz) === true;
      return `<article class="kafelek kolor-${esc(k.kolor)}${odb.length ? ' ma-odbior' : ''}${odbOtwarty ? ' odbior-otwarty' : ''}${pod.length ? ' ma-podglad' : ''}${podOtwarty ? ' pozycje-otwarte' : ''}" data-klucz="${esc(k.klucz)}">
        <header><h3>${esc(k.naglowek)}</h3></header>
        ${k.podpis ? `<div class="podpis-karty slaby">${esc(k.podpis)}</div>` : ''}
        <div class="stan-zmiany ${W.stanKafelkaCzerwony(k) ? 'nieotwarta' : ''}">${esc(stan)}</div>
        <div class="postep" role="progressbar" aria-valuemin="0" aria-valuemax="${k.wszystkie}" aria-valuenow="${k.zrobione}"><span style="width:${proc}%"></span></div>
        <div class="liczby"><b>${k.zrobione}/${k.wszystkie}</b>${k.najblizsza ? ` <span class="najblizsza" title="${esc(`Następne ${k.najblizsza.godz} · ${k.najblizsza.nazwa}`)}">Następne ${esc(k.najblizsza.godz)} · ${esc(k.najblizsza.nazwa)}</span>` : { wszystko: ' <span>Wszystko zrobione</span>', brak: ' <span>Brak planu</span>' }[W.stanPostepuKarty(k)] || ''}</div>
        ${k.opoznione.length ? `<ul class="opoznione" aria-label="Opóźnione">${opoz}</ul>` : ''}
        ${pod.length ? `<button type="button" class="maly karta-pozycje-przycisk" data-karta-pozycje aria-expanded="${podOtwarty}" aria-controls="pk-${esc(k.klucz)}">Wszystkie pozycje · ${podZrobione}/${podWszystkie} <span aria-hidden="true">${ik(podOtwarty ? 'szewron-gora' : 'szewron-dol', 14)}</span></button>` : ''}
        ${podOtwarty ? `<div class="karta-pozycje" id="pk-${esc(k.klucz)}">${chipyPozycji(pod, filtrPozycjiKarty.get(k.klucz) || 'wszystkie')}${pod.map(z => podgladPozycji(z, pod.length > 1, filtrPozycjiKarty.get(k.klucz) || 'wszystkie', mozeOdbierac)).join('')}</div>` : ''}
        ${odb.length ? `<details class="kafelek-odbior" data-klucz="${esc(k.klucz)}"${odbOtwarty ? ' open' : ''}><summary>Do odbioru <span class="znacznik uwaga">${odb.length}</span></summary>
          <div class="lista">${odb.map(wierszZlecenia).join('')}</div></details>` : ''}
      </article>`;
    }).concat(kartyKarencji.map(kartaKarencji)).join('');
    $('kafelki').dataset.pustyTekst = Panel.sciezka(W.pustyObchod(d.slowniki, d.zmiana));
    ladujZdjeciaLeniwie($('kafelki'));
    // Kafelek mistrza liczy się do „Opóźnione checklisty” na Pulpicie tak samo jak kafelek linii (czerwony = po terminie).
    return karty.filter(kartaPasuje);
  }

  /* Lista wszystkich pozycji jednej checklisty w karcie obchodu: zrobione (z dowodami), po terminie i do zrobienia. */
  function chipyPozycji(pod, wybrany) {
    const wszystkie = pod.flatMap(z => z.pozycje);
    const licz = kod => wszystkie.filter(p => W.pozycjaPasujeDoFiltru(p, kod)).length;
    return `<div class="chipy karta-chipy" role="group" aria-label="Pokaż pozycje">${W.FILTRY_POZYCJI.map(([kod, nazwa]) =>
      `<button type="button" class="chip maly" data-karta-filtr="${kod}" aria-pressed="${kod === wybrany}">${esc(nazwa)} · ${licz(kod)}</button>`).join('')}</div>`;
  }
  function podgladPozycji(z, zTytulem, filtr, mozeOdbierac) {
    const ZN = { wykonana: '✓', pominieta: '–', czeka: '○' };
    const widoczne = z.pozycje.filter(p => W.pozycjaPasujeDoFiltru(p, filtr || 'wszystkie'));
    if (!widoczne.length) return zTytulem ? '' : '<p class="slaby">Brak pozycji w tym filtrze.</p>';
    const wolno = ODBIOR_POZYCJI_W_KARCIE && !!mozeOdbierac && z.moznaOdebrac && z.mozeOdbieracPozycje && mozeWyslac('zlecenie.pozycja_odebrana');
    return `<section class="karta-pozycje-lista" data-id="${esc(z.id)}">${zTytulem ? `<div class="slaby">${esc(z.tytul)}</div>` : ''}<ul>${widoczne.map(p => `
      <li class="stan-${esc(p.stan)}${p.spozniona ? ' spozniona' : ''}"><div class="poz-wiersz"><span aria-hidden="true">${znakIk(ZN[p.stan])}</span> ${p.godz ? `<span class="slaby">${esc(p.godz)}</span> ` : ''}${esc(p.nazwa)}${
        p.spozniona ? ' <span class="znacznik alarm">po terminie</span>' : p.stan === 'czeka' ? ' <span class="slaby">do zrobienia</span>' : ''}${przyciskiPozycjiHtml(z, p, wolno)}</div>${p.stan !== 'czeka' ? dowodyPozycji(z, p) : ''}</li>`).join('')}</ul></section>`;
  }

  function rysujAwarie(wiersze) {
    // P11 (audyt 10.12): kafelek „Stoi linii” liczy linie, a tu były maszyny („Zatrzymane: 5” obok „Stoi linii 3”) — teraz oba wprost.
    const stoja = wiersze.filter(w => w.zatrzymuje);
    const stoiMaszyn = new Set(stoja.map(w => w.maszyna)).size, stoiLinii = new Set(stoja.map(w => w.linia)).size;
    const stoi = !stoja.length ? '' : W.wieleLinii(hala.slowniki) ? `Stoi linii: ${stoiLinii} · maszyn: ${stoiMaszyn}` : `Stoi maszyn: ${stoiMaszyn}`;
    najnowszeNaPulpicie.awarie = wiersze.reduce((m, w) => Math.max(m, Date.parse(w.czasZgloszenia) || 0), 0);   // nowa awaria odsłania ukryte „Awarie”
    idyNaPulpicie.awarie = wiersze.map(w => String(w.id));   // … także ze starszym czasem z telefonu (recenzja 7/8.12)
    $('licznik-awarii').innerHTML = wiersze.length
      ? `${stoi ? `<span class="znacznik alarm">${esc(stoi)}</span> ` : ''}<span class="znacznik info">Aktywne: ${wiersze.length}</span>` : '';
    // Zwarty pasek (właściciel 2026-11-18): bez awarii jedna cienka linia, przy awariach zwarte wiersze (maszyna, licznik, status, mechanik, miniatura).
    $('lista-awarii').closest('section').classList.toggle('bez-awarii', !wiersze.length);
    // Właściciel 2026-12-12: są awarie → sekcja „Awarie” stoi na samej górze Pulpitu (pod rzędem filtrów); bez awarii zostaje cienką linią na dole.
    $('na-zywo').classList.toggle('sa-awarie', !!wiersze.length);
    $('lista-awarii').innerHTML = wiersze.map(w => `
      <article class="awaria zwarta ${w.zatrzymuje ? 'zatrzymanie' : ''} ${w.czeka && w.czeka.alarm ? 'alarm-potwierdzenia' : ''} ${swieze('awaria|' + w.id) ? 'nowy' : ''}">
        <div class="licznik-przestoju" data-od="${esc(Date.parse(w.czasZgloszenia) || '')}">${esc(W.licznik(w.przestojMs))}</div>
        <div class="opis">
          <div class="maszyna"><b>${esc(w.maszynaNazwa)}</b> <span class="slaby">${esc(w.maszyna)}${w.liniaNazwa ? ` · <span class="nazwa-linii">${esc(w.liniaNazwa)}</span>` : ''}</span></div>
          <div class="szczegoly">
            <span class="znacznik ${statusKlasa(w.status)}">${esc(w.etykieta)}</span>
            ${w.zatrzymuje ? '' : `<span class="znacznik neutral">${esc(w.priorytetNazwa)}</span>`}
            ${w.mechanik ? `<span>${esc(w.mechanik)}</span>` : ''}
            ${w.czeka ? `<span class="${w.czeka.alarm ? 'tekst-alarm' : ''}">${w.czeka.min ? `od ${esc(Hala.formatCzasu(w.czeka.min * 60000))}` : 'przed chwilą'}</span>` : ''}
          </div>
          ${w.opis ? `<div class="slaby tekst-opisu">${esc(w.opis)}</div>` : ''}
          ${w.mozeAnulowac ? `<div class="akcje-awarii"><button type="button" class="maly" data-akcja="anuluj-awarie" data-id="${esc(w.id)}" title="Fałszywy alarm albo zgłoszenie podwójne — awaria znika z listy">Odwołaj awarię</button></div>` : ''}
        </div>
        ${w.zdjecia.length ? `<div class="zdjecia">${w.zdjecia.map(id => `<button type="button" class="miniatura" data-zdjecie="${esc(id)}" data-podpis="${esc([w.maszynaNazwa, w.opis].filter(Boolean).join(' · '))}" aria-label="Powiększ zdjęcie awarii"><img data-plik="${esc(id)}" alt=""></button>`).join('')}</div>` : ''}
        <div class="numer slaby">${esc(w.numer)}<br> od ${esc(w.godzZgloszenia)}</div>
      </article>`).join('') || '<p class="pusto ok">Brak aktywnych awarii</p>';
    for (const e of $('lista-awarii').querySelectorAll('img[data-plik]'))
      zaladujZdjecie(e);
  }

  /* „Czeka na Ciebie” (właściciel 2026-11-26): na górze Pulpitu to, co czeka na decyzję zalogowanej osoby — te same wiersze i przyciski co w Zleceniach
     (html z zgloszenia.js), pilne na górze. Pusta lista = sekcja schowana (monitor nie ma przycisków, więc nigdy jej nie widzi). Rysujemy tylko przy zmianie. */
  let ostatniHtmlCzeka = null;
  function rysujCzeka(czeka) {
    const lista = document.body.classList.contains('tryb-ekran') ? [] : (czeka || []);
    $('pulpit-czeka').hidden = !lista.length;
    $('pulpit-czeka').classList.toggle('bez-pilnych', !lista.some(w => w.pilne));
    $('licznik-czeka').innerHTML = lista.length ? `<span class="znacznik ${lista.some(w => w.pilne) ? 'alarm' : 'neutral'}">${lista.length}</span>` : '';
    const html = lista.map(w => w.html).join('');
    if (html === ostatniHtmlCzeka) return;
    ostatniHtmlCzeka = html;
    $('lista-czeka').innerHTML = html;
    ladujZdjeciaLeniwie($('lista-czeka'));
  }

  /* „Pilne od zespołu” (2026-11-25): trwałe wpisy z „Pilne — powiadom kierownika”, ostatnie 48 godzin (W.pilneOdZespolu). Konto „ekran”
     (monitor) ich nie widzi — to wiadomość do kierownika i Menedżera. */
  // pilne.js (26.11) może nie dojść przy pierwszym starcie po wydaniu (stara kopia strony) — wtedy bez „Widziałem”, ale Panel działa.
  const pilneWpisy = () => window.PanelPilne || { bezWidzianych: l => l, widziane: () => [], przycisk: () => '', oznacz() {} };
  function rysujPilne(d, zlecenia) {
    const sekcja = $('pulpit-pilne');
    const ja = hala.pracownik && hala.pracownik.id;
    // Właściciel 2026-12-07: dawne „Ukryj” (klucz hala.panel.pilneUkryte.<id>, czas najnowszego ukrytego wpisu) chowało wpisy i całą sekcję
    // bez drogi powrotu — klucza już nie czytamy (zostaje w przeglądarce, nic nie kasujemy); sekcję zwija wspólne „Ukryj” / „Pokaż” (zastosujUkrycia).
    const wszystkie = ((hala.pracownik && (hala.pracownik.role || []).includes('ekran')) ? [] : W.pilneOdZespolu({ zlecenia, pracownicy: d.pracownicy, teraz: d.teraz, dzialy: mojeDzialy() }));
    najnowszeNaPulpicie.pilne = wszystkie.reduce((m, x) => Math.max(m, x.ms || 0), 0);
    idyNaPulpicie.pilne = wszystkie.map(x => `${x.id || ''}|${x.pozycja || ''}|${x.ms || 0}`);
    const wiersze = pilneWpisy().bezWidzianych(wszystkie, pilneWpisy().widziane(ja));   // 26.11: „Widziałem” przy wpisie (pilne.js)
    sekcja.hidden = !wiersze.length;
    $('licznik-pilnych').innerHTML = wiersze.length ? `<span class="znacznik alarm">${wiersze.length}</span>` : '';
    $('lista-pilnych').innerHTML = wiersze.map(w => {
      const podpis = [w.nazwaPozycji, w.tytul].filter(Boolean).join(' · ');
      return `<article class="pilne-wpis" data-id="${esc(w.id)}">
        <div class="opis"><div><b>${esc(w.nazwaPozycji || w.tytul || 'Zadanie')}</b>${w.nazwaPozycji && w.tytul ? ` <span class="slaby">${esc(w.tytul)}</span>` : ''}</div>
          <div class="slaby">${esc(w.kto)} · ${esc(W.godzina(w.czas))}</div>
          ${w.uwagi ? `<div class="tekst-opisu">${esc(w.uwagi)}</div>` : ''}</div>${pilneWpisy().przycisk(w)}
        ${w.zdjecia.length ? `<div class="zdjecia">${w.zdjecia.map(id => `<button type="button" class="miniatura" data-zdjecie="${esc(id)}" data-podpis="${esc(podpis)}" aria-label="Powiększ zdjęcie"><img data-plik="${esc(id)}" alt=""></button>`).join('')}</div>` : ''}
      </article>`;
    }).join('');
    ladujZdjeciaLeniwie($('lista-pilnych'));
  }
  /* Właściciel 2026-12-07: każda sekcja Pulpitu ma w nagłówku „Ukryj” / „Pokaż” (data-przelacz). Ukryta zostawia nagłówek z liczbą, treść
     ([data-tresc-sekcji]) znika. Pamięć na osobę w tej przeglądarce: hala.panel.ukryteSekcje.<id osoby> = { sekcja: true | ms | { ms, idy } } (W.sekcjaUkryta);
     „Pilne od zespołu” i „Awarie” pamiętają czas najnowszego wpisu — nowy pilny albo nowa awaria odsłania sekcję sama.
     Monitor (konto „ekran”) nie ma przycisków i zawsze pokazuje wszystko. */
  const SEKCJA_EL = { czeka: 'pulpit-czeka', pilne: 'pulpit-pilne', zmiana: 'pulpit-zlecenia', zlecenia: 'pulpit-zlecenia-zmiany', awarie: 'pulpit-awarie' };
  const najnowszeNaPulpicie = { pilne: 0, awarie: 0 };
  const idyNaPulpicie = { pilne: [], awarie: [] };   // idy widoczne teraz — zapis { ms, idy } przy „Ukryj” (W.wpisUkrycia)
  const kluczUkrytych = () => { const ja = hala.pracownik && hala.pracownik.id; return ja ? 'hala.panel.ukryteSekcje.' + ja : ''; };
  function ukryteSekcje() {
    const k = kluczUkrytych();
    try { const s = k && JSON.parse(pamiec.czytaj(k) || '{}'); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; }
  }
  function zapiszUkryte(stan) { const k = kluczUkrytych(); if (k) pamiec.zapisz(k, JSON.stringify(stan)); }
  function zastosujUkrycia() {
    const ekran = document.body.classList.contains('tryb-ekran');
    const stan = ekran ? {} : ukryteSekcje();
    let zmiana = false;
    for (const sekcja of W.SEKCJE_PULPITU) {
      const el = $(SEKCJA_EL[sekcja]);
      if (!el) continue;
      const ukryta = !ekran && W.sekcjaUkryta(stan[sekcja], najnowszeNaPulpicie[sekcja], idyNaPulpicie[sekcja]);
      if (!ekran && sekcja in stan && !ukryta) { delete stan[sekcja]; zmiana = true; }      // nowa awaria / nowy pilny odsłonił sekcję
      el.classList.toggle('zwinieta', ukryta);
      const p = el.querySelector(`[data-przelacz="${sekcja}"]`);
      if (p) { p.hidden = ekran; p.textContent = ukryta ? 'Pokaż' : 'Ukryj'; p.setAttribute('aria-expanded', String(!ukryta)); }
    }
    // „Aktualna zmiana” nie ma stałej liczby w nagłówku — po ukryciu mówi, ile kart checklist schowała.
    const karty = $('kafelki').querySelectorAll(':scope > .kafelek').length;
    $('licznik-kart').innerHTML = $('pulpit-zlecenia').classList.contains('zwinieta') && karty ? `<span class="znacznik neutral">${karty}</span>` : '';
    if (zmiana) zapiszUkryte(stan);
  }
  function odslonSekcje(sekcja) {
    const stan = ukryteSekcje();
    if (!(sekcja in stan)) return;
    delete stan[sekcja];
    zapiszUkryte(stan);
    zastosujUkrycia();
  }
  $('na-zywo').addEventListener('click', ev => {
    const b = ev.target.closest('[data-przelacz]');
    if (!b || !kluczUkrytych()) return;
    const sekcja = b.dataset.przelacz, stan = ukryteSekcje();
    if (b.getAttribute('aria-expanded') === 'true') stan[sekcja] = W.wpisUkrycia(sekcja, najnowszeNaPulpicie[sekcja], idyNaPulpicie[sekcja]);
    else delete stan[sekcja];
    zapiszUkryte(stan);
    zastosujUkrycia();
  });
  $('lista-pilnych').addEventListener('click', ev => {
    const widzialem = ev.target.closest('[data-widzialem]');
    if (widzialem) { pilneWpisy().oznacz(hala.pracownik && hala.pracownik.id, widzialem.dataset.widzialem); rysujPilne(dane(), hala.obiekty('zlecenie')); return; }
    const foto = ev.target.closest('[data-zdjecie]');
    if (foto) pokazZdjecie(foto.dataset.zdjecie, foto.dataset.podpis);
  });

  function statusKlasa(status) {
    // Słownik kolorów GK (właściciel 16.12): przyjęta = w toku (niebieski), naprawiona i czeka na lidera = uwaga (żółty).
    return { zgloszona: 'alarm', przyjeta: 'info', w_trakcie: 'info', wstrzymana: 'neutral', oczekuje_potwierdzenia: 'uwaga' }[status] || 'neutral';
  }


  /* Lista raportów jest przerysowywana przy każdym zdarzeniu i co 20 s — bez tej
     pamięci rozwinięty raport zwijałby się kierownikowi w trakcie czytania.   */
  const otwarteRaporty = new Set();
  $('lista-raportow').addEventListener('click', ev => { if (ev.target.closest('[data-bhp-raport]')) Panel.pokazZlecenia('do-zamkniecia', 'biezace', 'bhp'); });
  $('lista-raportow').addEventListener('toggle', ev => {
    const k = ev.target.dataset && ev.target.dataset.klucz;
    if (k) { if (ev.target.open) otwarteRaporty.add(k); else otwarteRaporty.delete(k); }
  }, true);

  // Przerysowanie co 20 s nie może zwijać sekcji, którą kierownik właśnie rozwinął.
  let nieotwarteRozwiniete = false;
  $('bez-raportu').addEventListener('toggle', ev => { if (ev.target.matches('details.nieotwarte')) nieotwarteRozwiniete = ev.target.open; }, true);
  const bezRaportu = d => W.zmianyBezRaportu({ zmianaLinii: klucz => hala.obiekt('zmiana_linii', klucz), slowniki: d.slowniki,
                                                pracownicy: d.pracownicy, teraz: d.teraz, zlecenia: hala.obiekty('zlecenie') });

  // Statystyki → Raporty (wyniki-widok.js woła to przy otwartej zakładce).
  Panel.rysujRaporty = d => rysujRaporty(d);
  function rysujRaporty(d) {
    if (Panel.widoki.proby) Panel.widoki.proby.rysuj(d);
    // Etap 3: zakończone zmiany bez raportu końcowego (2 doby) nad raportami — brak raportu też jest informacją.
    // Otwarte (lider zaczął i nie skończył) — na wierzchu; nieotwarte z szablonem (po weekendzie to szum) — zwinięte.
    const brak = bezRaportu(d), otw = brak.filter(b => b.otwarta), nieotw = brak.filter(b => !b.otwarta);
    const wiersz = b => `<li><span class="kiedy">${esc(b.zmianaOpis)}</span>${b.liniaNazwa ? ` <b>${esc(b.liniaNazwa)}</b>` : ''}
        ${b.otwarta ? '<span class="znacznik alarm">otwarta, bez raportu</span>' : ''}${b.lider ? ` <span class="slaby">${esc(b.lider)}</span>` : ''}</li>`;
    $('bez-raportu').hidden = !brak.length;
    $('bez-raportu').innerHTML = !brak.length ? '' : `
      ${otw.length ? `<h3>Zmiany bez raportu <span class="znacznik uwaga">${otw.length}</span></h3>
        <ul class="lista-bez-raportu">${otw.map(wiersz).join('')}</ul>` : ''}
      ${nieotw.length ? `<details class="nieotwarte" ${nieotwarteRozwiniete ? 'open' : ''}><summary>Nieotwarte (z zadaniem cyklicznym): ${nieotw.length}</summary>
        <ul class="lista-bez-raportu">${nieotw.map(wiersz).join('')}</ul></details>` : ''}`;
    // Audyt 11.12: okres od–do (Panel.zmianyRaportow w wyniki-widok.js; domyślnie wczoraj i dziś z pamięci jak dotąd).
    const zr = Panel.zmianyRaportow ? Panel.zmianyRaportow() : { zmiany: hala.obiekty('zmiana_linii'), domyslny: true };
    const lista = zr.tekst ? [] : W.raporty({ zmianyLinii: zr.zmiany, slowniki: d.slowniki, pracownicy: d.pracownicy }).filter(r => !zr.filtr || zr.filtr(r));
    $('lista-raportow').innerHTML = lista.map(r => `
      <details class="raport" data-klucz="${esc(r.klucz)}" ${otwarteRaporty.has(r.klucz) ? 'open' : ''}>
        <summary>
          <span class="kiedy">${esc(r.zmianaOpis)}</span>
          ${r.liniaNazwa ? `<b>${esc(r.liniaNazwa)}</b>` : ''}
          <span class="slaby">${esc(r.lider || '')}</span>
          <span class="skrot">
            ${r.checklista.wszystkie !== null ? `<span class="znacznik ${r.checklista.opoznione ? 'uwaga' : 'ok'}">Zadanie cykliczne ${esc(r.checklista.zrobione)}/${esc(r.checklista.wszystkie)}${r.checklista.opoznione ? ` · ${esc(r.checklista.opoznione)} po czasie` : ''}</span>` : ''}
            ${r.awarie ? `<span class="znacznik alarm">Awarie ${r.awarie} · ${esc(minutyAwarii(r.przestojMin))}</span>` : '<span class="znacznik ok">Bez awarii</span>'}
            ${r.proby.liczba ? `<span class="znacznik ${r.proby.braki ? 'uwaga' : 'ok'}">Braki ${esc(r.proby.braki)}/${esc(r.proby.sprawdzone)}</span>` : ''}
            ${r.bhp ? `<span class="znacznik alarm">BHP ${esc(r.bhp)}</span>` : ''}
          </span>
        </summary>
        <dl>
          ${r.obsada ? `<dt>Obsada</dt><dd>${esc(r.obsada.obecna ?? '—')} z ${esc(r.obsada.planowana ?? '—')}</dd>` : ''}
          <dt>Zadanie cykliczne</dt><dd>${r.checklista.wszystkie !== null ? `${esc(r.checklista.zrobione)}/${esc(r.checklista.wszystkie)}, opóźnione: ${esc(r.checklista.opoznione)}, pominięte: ${esc(r.checklista.pominiete)}` : '—'}</dd>
          <dt>Awarie</dt><dd>${awarieRaportu(r.awarieLista, d.slowniki)}</dd>
          <dt>Próby</dt><dd>${r.proby.liczba ? `${esc(r.proby.liczba)}, sprawdzone ${esc(r.proby.sprawdzone)}, braki ${esc(r.proby.braki)}${r.proby.proc !== null ? ` (${esc(W.procent(r.proby.proc))} %)` : ''}` : 'brak'}</dd>
          ${r.bhp ? `<dt>BHP</dt><dd>${esc(r.bhp)} ${r.bhp === 1 ? 'zgłoszenie' : r.bhp < 5 ? 'zgłoszenia' : 'zgłoszeń'} <button type="button" class="maly" data-bhp-raport>Zobacz zgłoszenia BHP</button></dd>` : ''}
          ${r.uwagi ? `<dt>Uwagi lidera</dt><dd>${esc(r.uwagi)}</dd>` : ''}
          <dt>Zamknięta</dt><dd>${esc(W.dataKrotka(r.czas))} ${esc(W.godzina(r.czas))}</dd>
        </dl>
      </details>`).join('') || `<p class="pusto">${esc(zr.tekst || (zr.domyslny ? 'Brak raportów z ostatnich dwóch dni' : 'Brak raportów w tym okresie'))}</p>`;
  }

  /* Właściciel 2026-12-10 (decyzja 4): Raporty zmian do PDF i Worda — te same raporty co lista (W.raporty, dwa dni). Pobierają te role, które
     mają zestawienia „Do Excela” (HalaEksport.dlaRol): od 11.12 Kierownik zakładu, Menedżer i Prezes; konto ekranu nie. Rysowane raz na sesję. */
  function rysujPobieranieRaportow(zalogowany) {
    const el = $('raporty-pobierz');
    if (!el) return;
    const moze = zalogowany && window.GKPliki && window.PanelPliki && HalaEksport.dlaRol((hala.pracownik && hala.pracownik.role) || []).length > 0;
    el.innerHTML = moze ? GKPliki.menu({ grupy: [{ co: 'raporty-zmian', formaty: ['pdf', 'docx'] }], klasa: 'do-prawej' }) : '';
    if (moze) GKPliki.podepnij(el, async w => {
      const zr = Panel.zmianyRaportow ? Panel.zmianyRaportow() : { zmiany: hala.obiekty('zmiana_linii') };     // ten sam okres co lista
      if (zr.tekst) { komunikat(zr.tekst, 'uwaga'); return; }
      const lista = W.raporty({ zmianyLinii: zr.zmiany, slowniki: hala.slowniki, pracownicy: hala.pracownicy }).filter(r => !zr.filtr || zr.filtr(r));
      const dok = PanelPliki.dokumentRaportow(lista, hala.slowniki, undefined, zr.opis);
      try { const r = await GKPliki.zapisz(w.format, dok, (zr.od && zr.do ? `gk-raporty-zmian-${zr.od === zr.do ? zr.od : `${zr.od}-${zr.do}`}` : `gk-raporty-zmian-${PanelPliki.dzienZakladu(hala.teraz())}`)); if (!r.druk) komunikat(`Pobrano: ${r.nazwa}`, 'ok'); }
      catch (e) { komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
    });
  }

  /* P25 (audyt 10.12): raport zmiany — przestój awarii w pełnych minutach z raportu lidera; przy awarii „0 min” to krócej niż minuta,
     więc „< 1 min”. Awarie jako lista „Wtryskarka Engel 1 · 3 min” (nazwa maszyny ze słownika, numer awarii szarym dopiskiem), nie ciąg kodów. */
  const minutyAwarii = min => (+min > 0 ? Hala.formatCzasu(+min * 60000) : '< 1 min');
  function awarieRaportu(lista, slowniki) {
    if (!(lista || []).length) return 'brak';
    const maszyny = (slowniki && slowniki.maszyny) || {};
    return `<ul class="raport-awarie">${lista.map(a => `<li><b>${esc((maszyny[a.maszyna] || {}).nazwa || a.maszyna)}</b> · ${esc(minutyAwarii(a.przestojMin))}
      <span class="slaby">${esc(a.numer)}${(maszyny[a.maszyna] || {}).nazwa ? ` · ${esc(a.maszyna)}` : ''}</span></li>`).join('')}</ul>`;
  }

  /* Sygnał bez rysowania. Schowana karta (Panel pod innym oknem, zminimalizowany) nie dostaje klatek
     (requestAnimationFrame stoi), więc sygnał liczony tylko przy rysowaniu milczał akurat wtedy, gdy kierownik nie patrzy
     (przegląd 2026-10-12). Po powrocie na kartę rysowanie widzi te alarmy jako znane — sygnał nie gra drugi raz, a miganie
     zostaje (swiezeDo). */
  function sygnalWTle() {
    if (!hala.zalogowany()) return;
    const d = dane();
    const wiersze = W.awarie({ awarie: hala.obiekty('awaria', a => a.aktywny), slowniki: d.slowniki, pracownicy: d.pracownicy,
                               stale: d.stale, teraz: d.teraz, alarmMin: hala.ustawienie('alarm_potwierdzenia_min', 30) });   // bez „ja”: tylko sygnał
    const jakosc = W.incydenty({ partie: hala.obiekty('partia'), alerty: hala.obiekty('alert'), slowniki: d.slowniki, zmiana: d.zmiana, teraz: d.teraz });
    // Pilne zgłoszenia też tutaj (audyt kodu 2026-11-30, P1): bez nich zbiór znanych alarmów tracił je przy schowanej karcie, więc po
    // powrocie na kartę „pilne” grało drugi raz, a nowe pilne zgłoszenie przy schowanej karcie nie grało wcale.
    const zgl = Panel.widoki.zgloszenia ? Panel.widoki.zgloszenia.czekaNaMnie(d) : [];
    sprawdzAlarmy(wiersze, jakosc.lista, pilneDoSygnalu(zgl));
  }
  // Te same pilne zgłoszenia do sygnału w narysuj i w sygnalWTle — jedna reguła.
  const pilneDoSygnalu = czeka => czeka.filter(w => w.pilne && w.rodzaj === 'zgloszenie');

  /* „Czeka na Ciebie”: zgłoszenia, narzędzia i BHP do decyzji tej osoby (zgloszenia.js) oraz zlecenia OD PREZESA do wykonania przez nią
     (W.zleceniaOdPrezesaDlaMnie, właściciel 2026-11-30) — wiersz zlecenia ten sam co w Zleceniach (przycisk „Wykonaj”). */
  function czekaNaMnie(d, zlecenia) {
    const zgl = Panel.widoki.zgloszenia ? Panel.widoki.zgloszenia.czekaNaMnie(d) : [];
    const odPrezesa = W.zleceniaOdPrezesaDlaMnie({ zlecenia, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, ja: hala.pracownik })
      .map(z => Object.assign(z, { html: wierszZlecenia(z) }));
    return W.czekaNaCiebie(zgl.concat(odPrezesa));
  }

  let zaplanowane = false;
  // Etap 3: osłona „palec na ekranie” (wspolne/palec.js, wzór: UR) — przerysowanie spod palca (tablet kierownika) podmieniało przycisk i połykało dotknięcie.
  const palec = window.HalaPalec.zainstaluj(() => narysuj());
  /* P29 (audyt 10.12, decyzja właściciela): ekran i zakładka w sessionStorage (nowy klucz, W.ekranDoPamieci/ekranZPamieci) — po F5
     i po aktualizacji Panel wraca tam, gdzie osoba była. Raz na załadowanie strony, przed obsługą adresu (#zlecenia z powiadomienia wygrywa). */
  const KLUCZ_EKRANU = 'hala.panel.ekran';
  let ekranPrzywrocony = false;
  Panel.zapamietajEkran = () => {
    if (!ekranPrzywrocony || !hala.pracownik) return;       // zanim przywrócimy, nie nadpisujemy zapisu Pulpitem startowym
    const a = Panel.widoki.administracja && Panel.widoki.administracja.stanEkranu ? Panel.widoki.administracja.stanEkranu() : {};
    const zakladka = Panel.widoki.wyniki ? Panel.widoki.wyniki.zakladka() : '';
    try { sessionStorage.setItem(KLUCZ_EKRANU, W.ekranDoPamieci(hala.pracownik.id, { widok: widokAktywny, tryb: trybZlecen, filtr: filtrZlecen, czesc: a.czesc, naLiscie: a.naLiscie, zakladka })); }
    catch (e) { /* tryb prywatny bez pamięci — bez szkody */ }
  };
  function przywrocEkran() {
    if (ekranPrzywrocony) return;
    let e = null;
    try { e = W.ekranZPamieci(sessionStorage.getItem(KLUCZ_EKRANU), hala.pracownik && hala.pracownik.id); } catch (x) { /* bez pamięci */ }
    ekranPrzywrocony = true;
    if (!e) {
      // Bez zapisu tej osoby: Pulpit i domyślne Zadania (W toku, bieżące) — nie to, co zostało po poprzedniej osobie w tej samej stronie.
      trybZlecen = 'biezace'; filtrZlecen = 'otwarte';
      const p = document.querySelector('.zakladki [data-widok="na-zywo"]');
      if (widokAktywny !== 'na-zywo' && p) p.click();
      return;
    }
    trybZlecen = e.tryb; filtrZlecen = e.filtr;
    const t = document.querySelector(`.zakladki [data-widok="${e.widok}"]`);
    if (!t || t.hidden || e.widok === 'na-zywo') return;            // bez prawa do ekranu (zmiana roli) — zostaje Pulpit
    if (e.widok === 'wiecej' && !naTelefonie.matches) return;        // „Więcej” zapamiętane na telefonie, F5 na komputerze — Pulpit
    // Statystyki: zakładka (Wyniki / Raporty / Pliki); wyniki-widok.js ładuje się po panel.js — jak część Ustawień niżej.
    if (e.widok === 'wyniki') {
      const naZakladce = () => { if (Panel.pokazStatystyki) Panel.pokazStatystyki(e.zakladka); };
      if (Panel.pokazStatystyki) naZakladce(); else window.addEventListener('load', naZakladce, { once: true });
      return;
    }
    t.click();
    if (e.widok !== 'administracja' || e.naLiscie || !e.czesc) return;
    // administracja.js ładuje się po panel.js — przy starcie strony część przywracamy, gdy jest już gotowy.
    const przejdz = () => { if (Panel.widoki.administracja && widokAktywny === 'administracja') Panel.widoki.administracja.przejdz(e.czesc); };
    if (Panel.widoki.administracja) przejdz(); else window.addEventListener('load', przejdz, { once: true });
  }

  function narysuj() {
    if (document.hidden) sygnalWTle();
    if (palec.zajety()) return;
    // Strumień potrafi przynieść kilkadziesiąt zdarzeń naraz (np. po powrocie sieci) — rysujemy raz na klatkę.
    if (zaplanowane) return;
    zaplanowane = true;
    requestAnimationFrame(() => {
      zaplanowane = false;
      if (!hala.zalogowany()) return;
      const d = dane();
      rysujNaglowek(d);
      // Awarie i incydenty liczymy zawsze — nowe zatrzymanie ma dać sygnał także na zakładce „Raporty”.
      const awarie = hala.obiekty('awaria', a => a.aktywny);
      const wiersze = W.awarie({ awarie, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale,
                                 teraz: d.teraz, alarmMin: hala.ustawienie('alarm_potwierdzenia_min', 30), ja: hala.pracownik });
      const jakosc = W.incydenty({ partie: hala.obiekty('partia'), alerty: hala.obiekty('alert'), slowniki: d.slowniki, zmiana: d.zmiana, teraz: d.teraz });
      const zlecenia = hala.obiekty('zlecenie');           // raz na rysowanie (P4) — hala.obiekty przechodzi całą pamięć i sortuje
      // Właściciel 2026-11-26: „Czeka na Ciebie” — liczone zawsze (dźwięk pilnego zgłoszenia także na innych zakładkach).
      const czeka = czekaNaMnie(d, zlecenia);
      sprawdzAlarmy(wiersze, jakosc.lista, pilneDoSygnalu(czeka));
      // P12 (audyt kodu 2026-11-30): plakietka = to, co ta osoba może teraz odebrać — jak przyciski „Odbierz” na liście (części razem z całością).
      const doZamkniecia = W.plakietkaZlecen({ zlecenia, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz,
                                               ja: hala.pracownik, mozeOdbierac: mozeWyslac('zlecenie.zamkniete') });
      $('plakietka-zlecen').hidden = !doZamkniecia;
      $('plakietka-zlecen').textContent = doZamkniecia || '';
      if (widokAktywny === 'na-zywo') {
        const linie = rysujKafelki(d, awarie, zlecenia);
        rysujAwarie(wiersze);
        rysujPilne(d, zlecenia);
        rysujCzeka(czeka);
        // Zlecenie od Prezesa stoi już w „Czeka na Ciebie” — blok „Zlecenia na tę zmianę” go nie powtarza.
        rysujBiezace(d, zlecenia, new Set(czeka.filter(w => w.rodzaj === 'kierownik').map(w => w.id)));
        zastosujUkrycia();
        // P4 (właściciel 2026-11-27): „Zlecenia” i „Zlecenia po terminie” liczą według filtrów Pulpitu (dział, „mój dział i moje”, osoba,
        // „tylko spóźnione”) — jak lista pod kafelkami. Awarie, „Do decyzji” i reszta jak dotąd (lista Awarii nie ma filtrów).
        const zleceniaKafelkow = document.body.classList.contains('tryb-ekran') ? zlecenia : W.zleceniaWedlugFiltrow(zlecenia,
          W.zlecenia({ zlecenia, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, filtr: 'w-toku', ja: hala.pracownik }),
          Object.assign({}, biezace, { dzial: biezaceDzial(), mojeDzialy: mojeDzialy() || [], ja: hala.pracownik && hala.pracownik.id }));
        rysujLiczby(W.kafelki({ kafelkiLinii: linie, wierszeAwarii: wiersze, incydenty: jakosc, zlecenia: zleceniaKafelkow, teraz: d.teraz, bezRaportu: bezRaportu(d),
                                slowniki: d.slowniki, urzadzenia, czeka }));
        pokazJeszcze();
      } else if (widokAktywny === 'zlecenia') {
        rysujZlecenia(d, zlecenia);
        if ($('okno-wykonania').open && Panel.widoki.zgloszenia) Panel.widoki.zgloszenia.odswiezWykonanie();
      } else if (widokAktywny === 'wyniki') {
        if (Panel.widoki.wyniki) Panel.widoki.wyniki.rysuj(d);
      } else if (widokAktywny === 'rcp') {
        if (Panel.widoki.rcp) Panel.widoki.rcp.rysuj($('rcp'));
      } else if (widokAktywny === 'kamery') {
        if (Panel.widoki.kamery) Panel.widoki.kamery.rysuj($('kamery'));
      } else if (widokAktywny === 'administracja') {
        if (Panel.widoki.administracja) Panel.widoki.administracja.rysuj(d);
      }
    });
  }

  // ------------------------------------------------------------ pulpit: liczby w nagłówkach sekcji

  /* Właściciel 2026-12-12: Pulpit BEZ kafelków liczb — u wszystkich, także na monitorze (konto „ekran”). Pulpit zaczyna się od awarii,
     a liczby stoją w nagłówkach sekcji: „Awarie” (stoi / aktywne — rysujAwarie), „Czeka na Ciebie” (rysujCzeka), „Aktualna zmiana”
     (opóźnione zadania cykliczne, po terminie, do odbioru) i w jednej linii pod filtrami (zmiany bez raportu, urządzenia). Te same
     wyliczenia co dotąd (W.kafelki) i te same cele dotknięcia; definicja „i” została jako podpowiedź (title).
     „Zmiany bez raportu” prowadzi do Statystyki → Raporty tylko u tych, którzy mają tę zakładkę (kierownik działu, ekran: sama liczba).
     Gdy nic nie stoi i nic nie jest spóźnione — jedno spokojne zdanie „Wszystko w porządku” w tej samej linii pod filtrami. */
  const maRaporty = () => !document.querySelector('.zakladki [data-widok="wyniki"]').hidden && !!(Panel.widoki.wyniki && Panel.widoki.wyniki.zakladki().includes('raporty'));
  function liczbaSekcji(x) {
    const M = window.HalaMiary;
    const mozna = x.cel && (x.cel !== 'bez-raportu' || maRaporty());
    const tresc = esc(x.napis) + (x.dopisek ? ` <span class="dopisek">· ${esc(x.dopisek)}</span>` : '');
    const opis = M && x.info ? ` title="${esc(M.title(x.info))}"` : '';
    return mozna ? `<button type="button" class="znacznik ${esc(x.klasa)} liczba-sekcji" data-liczba="${esc(x.cel)}"${opis}>${tresc}</button>`
      : `<span class="znacznik ${esc(x.klasa)}"${opis}>${tresc}</span>`;
  }
  function rysujLiczby(lista) {
    const l = W.liczbyPulpitu(lista);
    $('liczby-zmiany').innerHTML = l.zmiana.map(liczbaSekcji).join(' ');
    const spokoj = l.spokoj ? '<span class="spokoj">' + ik('haczyk', 18) + 'Wszystko w porządku — nic nie stoi, nic nie jest spóźnione</span>' : '';
    $('pulpit-uwagi').hidden = !spokoj && !l.uwagi.length;
    $('pulpit-uwagi').innerHTML = spokoj + l.uwagi.map(liczbaSekcji).join(' ');
    // Monitor nie ma filtrów ani „+ Nowe” — pusta górna karta nie zajmuje miejsca.
    $('pulpit-gora').hidden = document.body.classList.contains('tryb-ekran') && $('pulpit-uwagi').hidden;
  }
  // Liczby w nagłówkach sekcji (Pulpit bez kafelków) prowadzą tam, dokąd prowadziły kafelki.
  $('na-zywo').addEventListener('click', ev => {
    const b = ev.target.closest('[data-liczba]');
    if (!b) return;
    const cel = b.dataset.liczba;
    if (cel === 'do-odbioru') Panel.pokazZlecenia('do-zamkniecia', 'biezace');
    if (cel === 'po-terminie') Panel.pokazZlecenia('otwarte', 'biezace');
    if (cel === 'bez-raportu') Panel.pokazStatystyki('raporty');
    if (cel === 'urzadzenia') pokazUrzadzenia();
  });

  /* D78: „Urządzenia z niewysłanymi zapisami” — telefony meldują swoją kolejkę (hala.js → /api/v1/urzadzenie/kolejka),
     Panel pyta hub co minutę. Same liczby: kto i ile; wysyła ta osoba po zalogowaniu albo kierownik z tego telefonu
     (żółty pasek „Czeka na wysłanie” → „Zapisy innych osób… Wyślij”). Bez sieci — ostatnia znana lista. */
  let urzadzenia = [];
  /* Audyt 0529: role trasy GET /api/v1/panel/urzadzenia (serwer/rozszerzenie.py; Menedżer zawsze). Osoba jednego modułu (Lider, Mechanik…)
     logowana w ramce Panelu przez powłokę nie pyta — hub i tak odmawia (403 w konsoli). Zgodność list pilnuje testuj.py. */
  const ROLE_URZADZEN = ['kierownik', 'kierownik_ur', 'kierownik_kj', 'kierownik_mag', 'ekran', 'prezes', 'admin'];
  async function wczytajUrzadzenia() {
    if (!hala.zalogowany() || (hala.trybOffline && hala.trybOffline())) return;
    if (!((hala.pracownik && hala.pracownik.role) || []).some(r => ROLE_URZADZEN.includes(r))) { urzadzenia = []; return; }
    try {
      urzadzenia = ((await hala.zapytaj('GET', '/api/v1/panel/urzadzenia')) || {}).urzadzenia || [];
      narysuj();
    } catch (e) { /* bez sieci albo starszy hub — zostaje to, co było */ }
  }
  setInterval(wczytajUrzadzenia, 60000);
  hala.na('sesja', s => { if (s && s.zalogowany) wczytajUrzadzenia(); else urzadzenia = []; });
  function pokazUrzadzenia() {
    let d = document.getElementById('okno-urzadzen');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'okno-urzadzen';
      d.className = 'hala-okno';
      document.body.appendChild(d);
    }
    const lista = W.opisUrzadzen(urzadzenia, hala.teraz());
    d.innerHTML = `<form method="dialog"><h2>Urządzenia z niewysłanymi zapisami</h2>
      ${lista.map(u => `<p><b>${esc(u.tytul)}</b><br>${esc(u.osoby)}<br><span class="slaby">${esc(u.opis)}</span></p>`).join('') || '<p>Nic nie czeka.</p>'}
      <p class="slaby">Zapisy wyślą się, gdy ta osoba zaloguje się na swoim telefonie. Na wspólnym telefonie wyśle je też kierownik albo Menedżer: żółty pasek „Czeka na wysłanie” u góry → Wyślij przy tej osobie.</p>
      <div class="hala-okno-przyciski"><button type="submit" class="glowny">Zamknij</button></div></form>`;
    if (!d.open) d.showModal();
  }

  // ------------------------------------------------------------ zlecenia dla działów (kierownik)

  let filtrZlecen = 'otwarte', trybZlecen = 'biezace';
  const wZamknietych = () => filtrZlecen === 'zamkniete' || filtrZlecen === 'przepadlo';   // Odebrane i Przepadło: okres, starsze z serwera
  /* Wybór filtra, trybu (biezace | stale) i rodzaju z zewnątrz (kafelek „Zlecenia po terminie” na pulpicie, push, BHP).
     Rodzaj podany — tylko ten (np. BHP); bez rodzaju — filtr rodzaju czyszczony, żeby kafelek pokazał wszystko. */
  Panel.pokazZlecenia = (filtr, tryb, rodzaj, zachowaj) => {
    // Wariant B (2026-11-24): „W toku” i „Do odbioru” wracają na ekran Zlecenia (pełne akcje); Pulpit ma tylko karty checklist.
    // B2 (decyzja właściciela 11.12): „Do odbioru” ma znowu swój chip — filtr 'do-zamkniecia' otwiera go wprost.
    if (filtr) filtrZlecen = filtr;
    if (tryb) trybZlecen = tryb;
    filtry.rodzaj = rodzaj || '';
    const fr = $('filtry-zlecen');
    if (fr && fr.rodzaj) fr.rodzaj.value = filtry.rodzaj;
    document.querySelector('.zakladki [data-widok="zlecenia"]').click();
    $('lista-zlecen').scrollTop = 0;       // spóźnione są na górze listy — tam ma patrzeć kierownik
  };
  /* Adres #zlecenia = dotknięte powiadomienie „Po terminie” (hala-push-sw.js otwiera ./#zlecenia albo przysyła
     otwartemu Panelowi {typ:'otworz'}): od razu Zlecenia „W toku” — spóźnione stoją tam na górze z ⏰ (UI etap 2).
     Adres czyścimy, żeby następne powiadomienie z tym samym adresem znowu zadziałało, a odświeżenie strony nie
     przełączało widoku. Przed zalogowaniem adres czeka — pokazSesje woła to jeszcze raz po zalogowaniu. */
  /* Kafelek „Do decyzji” i powiadomienie o pilnym zgłoszeniu (#czeka): Pulpit, przewinięty do sekcji „Czeka na Ciebie”. */
  function pokazCzeka() {
    const z = document.querySelector('.zakladki [data-widok="na-zywo"]');
    if (z && widokAktywny !== 'na-zywo') z.click();
    odslonSekcje('czeka');            // kafelek „Do decyzji” i push o pilnym prowadzą do treści — ukryta sekcja się odsłania
    setTimeout(() => { const s = $('pulpit-czeka'); if (s && !s.hidden) s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50);
  }
  function obsluzAdres() {
    if (!hala.zalogowany() || !['#zlecenia', '#administracja', '#ustawienia', '#urlopy', '#rcp', '#checklisty', '#bhp', '#pilne', '#pulpit', '#czeka', '#kamery', '#role'].includes(location.hash)) return;
    const adres = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* stary adres zostanie — bez szkody */ }
    // #administracja = dotknięty alarm huba (etap 2: kopia, adres na Pages, token, miejsce; adres w pushu huba bez zmian) — Ustawienia
    // (dawna Administracja; #ustawienia to ten sam ekran). U Menedżera nad częściami świeci czerwona wstęga, a przy każdym alarmie
    // „Pokaż” prowadzi tam, gdzie się go naprawia.
    if (adres === '#administracja' || adres === '#ustawienia') {
      if ($('menu-administracja').hidden) return;
      $('menu-administracja').click();
      // Push alarmu (#administracja) — od razu część z alarmem (np. Serwer → Kopie), nie domyślne Moje konto.
      if (adres === '#administracja' && Panel.widoki.administracja && Panel.widoki.administracja.pokazAlarm) Panel.widoki.administracja.pokazAlarm();
      return;
    }
    // #role (audyt końcowy 18.12, R7): Lider UR i Kierownik KJ — Ustawienia → Zakład → „Role i uprawnienia” w UR/KJ (Hala.skrotyDoPanelu).
    // Ustawienia od razu na części Role (tabela działu); bez tej części (inna rola) — samo Ustawienia, jak #ustawienia.
    if (adres === '#role') {
      if ($('menu-administracja').hidden) return;
      $('menu-administracja').click();
      const A = Panel.widoki.administracja;
      if (A && A.przejdz && W.czesciAdministracji(Panel.dostepAdministracji()).includes('role')) A.przejdz('role');
      return;
    }
    // #rcp — dotknięte powiadomienie o wniosku urlopowym (D97, push huba rcp.wniosek): RCP → Wnioski urlopowe (kto ma RCP).
    if (adres === '#rcp') {
      const t = document.querySelector('.zakladki [data-widok="rcp"]');
      if (!t || t.hidden) return;
      if (Panel.widoki.rcp) Panel.widoki.rcp.otworz('wnioski');
      if (widokAktywny !== 'rcp') t.click();       // bez części „Wnioski” (Prezes — podgląd) — samo RCP
      return;
    }
    // #urlopy (stary adres skrótów z UR i KJ) → Ustawienia → Urlopy.
    if (adres === '#urlopy') {
      if ($('menu-administracja').hidden) return;
      $('menu-administracja').click();
      setTimeout(() => { const c = document.querySelector('#administracja .chip[data-czesc="urlopy"]'); if (c && !c.hidden) c.click(); }, 0);
      return;
    }
    // #checklisty — dawna pozycja menu (UI etap 3: część Administracji); stare zakładki i linki dalej trafiają w szablony.
    if (adres === '#checklisty') {
      // D60: szablony checklisty lidera są w Zlecenia → Zapisane (stare zakładki i linki trafiają tam).
      Panel.pokazZlecenia(null, 'stale');
      return;
    }
    // #pilne — dotknięte powiadomienie „Pilne — powiadom kierownika” (2026-11-25): Pulpit, gdzie stoi sekcja „Pilne od zespołu”.
    // #pulpit — poranne podsumowanie (2026-12-17, push i wpis w dzwonku): też Pulpit.
    if (adres === '#pilne' || adres === '#pulpit') { const z = document.querySelector('.zakladki [data-widok="na-zywo"]'); if (z) z.click(); return; }
    // #czeka — dotknięte powiadomienie o pilnym zgłoszeniu (2026-11-26): Pulpit, sekcja „Czeka na Ciebie”.
    if (adres === '#czeka') { pokazCzeka(); return; }
    // #kamery (2026-12-14) — bezpośredni odnośnik do podglądu kamer (zakładka widoczna tylko dla ról z kamerami; inni zostają, gdzie byli).
    if (adres === '#kamery') { const k = document.querySelector('.zakladki [data-widok="kamery"]'); if (k && !k.hidden) k.click(); return; }
    // #bhp — dotknięte powiadomienie o zgłoszeniu BHP (D59): lista ⛑ BHP, otwarte na górze.
    if (adres === '#bhp') { Panel.pokazZlecenia('do-zamkniecia', 'biezace', 'bhp'); return; }
    Panel.pokazZlecenia('otwarte', 'biezace');
  }
  window.addEventListener('hashchange', obsluzAdres);
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data && ev.data.typ === 'otworz' && ev.data.adres) { window.focus(); location.hash = ev.data.adres; }
  });
  $('filtr-zlecen').addEventListener('click', ev => {
    const b = ev.target.closest('[data-filtr]');
    if (b) { filtrZlecen = b.dataset.filtr; Panel.zapamietajEkran(); narysuj(); }
  });
  $('tryb-zlecen').addEventListener('click', ev => {
    const b = ev.target.closest('[data-tryb]');
    if (b) { trybZlecen = b.dataset.tryb; Panel.zapamietajEkran(); narysuj(); }
  });

  // ------------------------------------------------------------ D4: jedno globalne „Szukaj” (przycisk w nagłówku)

  /* Okno „Szukaj”: pole + lista wyników z W.szukaj (czysta funkcja w widok.js). Przeszukuje to, co Panel już ma: zlecenia z
     bieżących dwóch dób, zamknięte dociągnięte z serwera przez filtr Okres (starsze.lista) i słowniki — nic nowego z serwera.
     Dotknięcie wyniku otwiera Zlecenia z odpowiednim filtrem (osoba, maszyna, linia, dział) albo z zaznaczonym zleceniem. Filtry
     ustawione przy przejściu NIE są zapisywane do pamięci (to skrót, nie wybór — jak kafelek „BHP”), więc po odświeżeniu wracają
     te, które osoba sobie zapamiętała. */
  let szukajWyniki = [];
  let zaznaczZlecenie = null;
  function wierszeDoSzukania() {
    const d = dane();
    const jest = new Set();
    const wszystkie = [];
    for (const z of hala.obiekty('zlecenie').concat(starsze.lista || [])) if (z && !jest.has(z.id)) { jest.add(z.id); wszystkie.push(z); }
    return { d, wiersze: W.zlecenia({ zlecenia: wszystkie, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz, filtr: 'wszystkie', ja: hala.pracownik }) };
  }
  const zaKrotkaFraza = fraza => String(fraza || '').trim().length < 2;
  function rysujWynikiSzukania(fraza, lista) {
    const { d, wiersze } = wierszeDoSzukania();
    szukajWyniki = W.szukaj({ fraza, zlecenia: wiersze, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, ja: hala.pracownik });
    if (!fraza.trim()) { lista.innerHTML = '<p class="slaby">Wpisz numer zadania (ZL-…), tytuł, zapisane, osobę, maszynę, linię albo dział.</p>'; return; }
    if (!szukajWyniki.length) { lista.innerHTML = `<p class="pusto">${zaKrotkaFraza(fraza) ? 'Wpisz co najmniej 2 znaki.' : 'Nic nie znaleziono. Sprawdź pisownię albo wpisz numer zadania.'}</p>`; return; }
    let rodzaj = '';
    lista.innerHTML = szukajWyniki.map((w, i) => {
      const naglowek = w.rodzaj !== rodzaj ? `<h3 class="szukaj-grupa">${esc(W.NAZWY_WYNIKOW[w.rodzaj])}</h3>` : '';
      rodzaj = w.rodzaj;
      const znacznik = w.rodzaj !== 'zlecenie' && w.rodzaj !== 'zapisane' ? `<span class="znacznik neutral">${w.liczba} ${w.liczba === 1 ? 'zadanie' : 'zadań'}</span>` : (w.znacznik ? `<span class="znacznik neutral">${esc(w.znacznik)}</span>` : '');
      return `${naglowek}<button type="button" class="szukaj-wynik" data-n="${i}"><span class="szukaj-tekst"><b title="${esc(w.tytul)}">${esc(w.tytul)}</b>${w.opis ? `<span class="slaby">${esc(w.opis)}</span>` : ''}</span>${znacznik}</button>`;
    }).join('');
  }
  function otworzSzukanie() {
    if (!hala.zalogowany() || document.body.classList.contains('tryb-ekran')) return;
    let o = document.getElementById('okno-szukaj');
    if (!o) {
      o = document.createElement('dialog');
      o.id = 'okno-szukaj';
      o.className = 'hala-okno okno-szukaj';
      o.setAttribute('aria-label', 'Szukaj');
      o.innerHTML = `<form method="dialog"><h2>Szukaj</h2>
        <input id="szukaj-pole" type="search" autocomplete="off" enterkeyhint="search" aria-label="Szukaj: zadanie, osoba, maszyna, linia, dział" placeholder="ZL-…, tytuł, osoba, maszyna, dział">
        <div id="szukaj-wyniki" class="szukaj-wyniki" aria-live="polite"></div>
        <div class="hala-okno-przyciski"><button type="submit">Zamknij</button></div></form>`;
      document.body.appendChild(o);
      $('szukaj-pole').addEventListener('input', () => rysujWynikiSzukania($('szukaj-pole').value, $('szukaj-wyniki')));
      $('szukaj-pole').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); const p = document.querySelector('#szukaj-wyniki .szukaj-wynik'); if (p) p.click(); } });
      $('szukaj-wyniki').addEventListener('click', ev => {
        const b = ev.target.closest('.szukaj-wynik');
        if (b) przejdzDoWyniku(szukajWyniki[+b.dataset.n]);
      });
    }
    $('szukaj-pole').value = '';
    rysujWynikiSzukania('', $('szukaj-wyniki'));
    if (!o.open) o.showModal();
    $('szukaj-pole').focus();
  }
  function przejdzDoWyniku(w) {
    if (!w) return;
    const n = w.nawigacja || {};
    const o = document.getElementById('okno-szukaj');
    if (o && o.open) o.close();
    // Zapisane (runda 2 przeglądu 2026-12-05): Zlecenia → Zapisane, wpis zaznaczony i przewinięty na ekran (filtry Zleceń bez zmian).
    if (n.tryb === 'stale') { zaznaczZapisane = n.zapisane || null; Panel.pokazZlecenia(null, 'stale', '', true); return; }
    // Skrót: czyste filtry (osoba / maszyna / linia / dział z wyniku), bez zapisu do pamięci — patrz komentarz wyżej.
    Object.assign(filtry, { dzial: n.dzial || '', osoba: n.osoba || '', rodzaj: '', status: '', linia: n.linia || '', maszyna: n.maszyna || '',
                            od: '', doDnia: '', spoznione: false });
    if ((n.filtr === 'zamkniete' || n.filtr === 'przepadlo') && filtry.okres < 7) filtry.okres = 7;
    zaznaczZlecenie = n.zlecenie || null;
    if (n.filtr !== 'zamkniete' && n.filtr !== 'przepadlo') Object.assign(biezace, { dzial: n.dzial || '', osoba: n.osoba || '', rodzaj: '', linia: n.linia || '', maszyna: n.maszyna || '', spoznione: false });
    Panel.pokazZlecenia(n.filtr || 'otwarte', 'biezace', '', true);
    if ((n.filtr === 'zamkniete' || n.filtr === 'przepadlo') && okresDni() > 2) { probaStarszych = okresDni(); wczytajStarsze(okresDni()); }
  }
  /* Po narysowaniu listy Zleceń: zlecenie wybrane w „Szukaj” dostaje ramkę i przewija się na ekran (raz). */
  let zaznaczZapisane = null;
  function zaznaczZnalezioneZapisane() {
    if (!zaznaczZapisane) return;
    const el = $('lista-stalych').querySelector(`[data-kod="${CSS.escape(zaznaczZapisane)}"]`);
    if (!el) return;
    zaznaczZapisane = null;
    el.classList.add('znalezione');
    el.scrollIntoView({ block: 'center' });
    setTimeout(() => el.classList.remove('znalezione'), 6000);
  }
  function zaznaczZnalezione() {
    if (!zaznaczZlecenie) return;
    const sel = `[data-id="${CSS.escape(zaznaczZlecenie)}"]`;
    const el = $('lista-zlecen').querySelector(sel) || $('kafelki').querySelector(sel) || $('lista-zlecen-zmiany').querySelector(sel);
    if (!el) return;
    zaznaczZlecenie = null;
    const wKarcie = el.closest('details.kafelek-odbior');
    if (wKarcie && !wKarcie.open) wKarcie.open = true;      // wynik Szukaj leży w zwiniętej części karty
    el.classList.add('znalezione');
    el.scrollIntoView({ block: 'center' });
    setTimeout(() => el.classList.remove('znalezione'), 6000);
  }
  $('szukaj').addEventListener('click', otworzSzukanie);
  // E5: na komputerze stałe pole w nagłówku (wyniki w panelu pod nim, te same co w oknie); lupa i okno zostają na telefonie.
  const szukajStale = window.HalaNaglowek ? window.HalaNaglowek.stalePole(document.querySelector('.naglowek .kto'), {
    // Test 19.12: na 1366 px podpowiedź z „dział” była ucięta (pole 26vw) — krócej; pełny opis zostaje w aria.
    znak: 'Szukaj: zadanie, osoba, maszyna', aria: 'Szukaj: zadanie, osoba, maszyna, linia, dział',
    rysuj: rysujWynikiSzukania, wybierz: b => przejdzDoWyniku(szukajWyniki[+b.dataset.n]) }) : null;
  document.addEventListener('keydown', ev => {
    if (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((ev.target || {}).tagName || '') && !document.querySelector('dialog[open]')) {
      ev.preventDefault();
      if (!(szukajStale && hala.zalogowany() && !document.body.classList.contains('tryb-ekran') && szukajStale.fokus())) otworzSzukanie();
    }
  });

  function klasaZlecenia(status) {
    // Słownik kolorów GK (16.12): „Do odbioru” = czeka na decyzję (żółty), „Odebrane” = koniec pracy (zielony).
    return { nowe: 'info', przyjete: 'info', wykonane: 'uwaga', odrzucone: 'uwaga', zamkniete: 'ok', anulowane: 'neutral',
             przepadlo: 'alarm', zaplanowane: 'neutral' }[status] || 'neutral';
  }


  function mozeZapisacStale() {
    const role = (hala.pracownik && hala.pracownik.role) || [];
    const zapis = (((hala.kontrakt || {}).slowniki || {}).zlecenia_stale || {}).zapis || [];
    return role.some(r => r === 'admin' || zapis.includes(r));
  }
  /* „+ Nowe” (2026-12-10): pozycje menu wg dzisiejszych praw — Zadanie = mozeWyslac('zlecenie.utworzone'), trzy zapisane
     (cykliczne, powtarzające się, zapisane) = mozeZapisacStale(). Bez żadnego wyboru menu znika (konto ekranu, KJ bez zapisu). */
  function ustawNowe(zalogowany) {
    const wybory = zalogowany ? W.wyboryNowego({ zleca: mozeWyslac('zlecenie.utworzone'), zapisuje: mozeZapisacStale() }) : [];
    for (const b of document.querySelectorAll('.nowe-menu-lista [data-nowe]')) b.hidden = !wybory.includes(b.dataset.nowe);
    $('nowe-menu').hidden = $('pulpit-nowe-menu').hidden = !wybory.length;
    return wybory;
  }
  Panel.mozeZapisacStale = mozeZapisacStale;
  // D59: lista BHP (zgloszenia.js) — kto może zamknąć zgłoszenie i dane do nazw (linie, stanowiska, osoby, stałe).
  Panel.mozeWyslac = typ => mozeWyslac(typ);
  Panel.dane = () => dane();

  /* D55: filtry listy zleceń. Okres dłuższy niż 2 dni (Zamknięte) — dociągamy zlecenia z serwera (GET /stan/zlecenie?od=),
     telefon/Panel trzyma w pamięci tylko dwie doby. */
  const filtry = { dzial: '', osoba: '', okres: 2, spoznione: false, rodzaj: '', status: '', linia: '', maszyna: '', od: '', doDnia: '', sort: W.SORT_DOMYSLNY, pulpitSort: '' };
  let starsze = { od: null, lista: [], wczytuje: false };
  /* ------------------------------------------------------------ Unifikacja E4 (właściciel 2026-11-23): „Aktualna zmiana” na Pulpicie
     Dawny „W toku” i „Do odbioru” z ekranu Zlecenia, z tymi samymi wierszami i akcjami (wierszZlecenia, obsluzKlikZlecenia, zgloszenia.js),
     nad Obchodami. Filtry tej sekcji (dział, osoba, rodzaj, linia, maszyna, „tylko spóźnione”) to stan w pamięci tej karty — nie zapisujemy ich
     i nie ruszamy kluczy hala.panel.filtry.<id> (te należą do listy „Zlecenia odebrane”). Domyślny dział jak w D76 (lider UR / kierownik KJ — „mój
     dział i moje”). Konto „ekran” (monitor) tej sekcji nie ma. */
  const ZERO_BIEZACYCH = { dzial: null, osoba: '', rodzaj: '', linia: '', maszyna: '', spoznione: false };   // maszyna: bez pola w filtrach, ustawia ją tylko Szukaj
  const biezace = Object.assign({}, ZERO_BIEZACYCH);
  const biezaceDzial = () => W.dzialFiltra(biezace.dzial === null ? dzialDomyslny() : biezace.dzial, mojeDzialy(), pelnyWgladZadan());
  // Pulpit pokazuje tylko karty checklist i „Zlecenia na tę zmianę” — filtra rodzaju nie ma (właściciel 2026-11-23); dawne Panel.pokazBiezace
  // (przejście na tę sekcję z zewnątrz) nikt nie wołał — usunięte w audycie kodu 2026-11-30.
  function wypelnijSelect(select, html, wartosc) {
    if (select.dataset.html !== html) { select.innerHTML = html; select.dataset.html = html; }
    select.value = wartosc;
    return select.value === wartosc;
  }
  function rysujFiltryBiezace(d) {
    const f = $('filtry-biezace');
    const dz = (d.stale && d.stale.dzialy) || [];
    const moje = mojeDzialy();
    const dzial = biezaceDzial();
    wypelnijSelect(f.dzial, opcjeDzialuHtml(dz, moje), dzial);
    const rolaDzialu = dzial === W.MOJE_DZIALY ? dz.filter(x => (moje || []).includes(x.kod)).flatMap(x => x.role || [])
      : dzial ? ((dz.find(x => x.kod === dzial) || {}).role || []) : null;
    const osoby = (d.pracownicy || []).filter(p => p.aktywny !== false && (!rolaDzialu || (p.role || []).some(r => rolaDzialu.includes(r))))
      .filter(p => (p.role || []).some(r => dz.some(x => (x.role || []).includes(r))));
    if (!wypelnijSelect(f.osoba, '<option value="">wszyscy</option>' + osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join(''), biezace.osoba)) biezace.osoba = '';
    f.spoznione.checked = biezace.spoznione;
    $('biezace-czysc').hidden = !(biezaceDzial() !== dzialDomyslny() || biezace.osoba || biezace.rodzaj || biezace.linia || biezace.maszyna || biezace.spoznione);
  }
  /* pominId — zlecenia, które stoją już w „Czeka na Ciebie” (zlecenia od Prezesa): w bloku „Zlecenia na tę zmianę” ich nie powtarzamy. */
  function rysujBiezace(d, lista, pominId) {
    const ekran = document.body.classList.contains('tryb-ekran');
    $('filtry-biezace').hidden = ekran;
    $('pulpit-zlecenia-zmiany').hidden = true;                // monitor (konto „ekran”) nie ma bloku zleceń — tylko karty checklist
    if (ekran) { if (!$('kafelki').children.length) $('kafelki').innerHTML = `<p class="pusto">${esc($('kafelki').dataset.pustyTekst || '')}</p>`; return; }
    rysujFiltryBiezace(d);
    // Właściciel 2026-11-23: kart zleceń działów na Pulpicie nie ma — wystarczy rozwinięcie karty checklisty (lista pozycji, odbiór; jej wiersze
    // wpisuje do zlecBufor rysujKafelki). Audyt kodu 2026-11-30 (P3): bez liczenia niewyświetlanych list „W toku” i „Do odbioru” przy każdym zdarzeniu.
    // Właściciel 2026-11-25: obok checklist pojedyncze zlecenia tej zmiany i dzisiejszego dnia — osobny blok pod kartami (filtry rzędu Pulpitu działają też na nie).
    const naZmiane = W.filtrujZlecenia(W.zleceniaNaZmiane({ zlecenia: lista, slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale, teraz: d.teraz,
      zmiana: d.zmiana, ja: hala.pracownik }), Object.assign({}, biezace, { dzial: biezaceDzial(), mojeDzialy: mojeDzialy() || [], ja: hala.pracownik && hala.pracownik.id }))
      .filter(z => !(pominId && pominId.has(z.id)));
    rysujZleceniaZmiany(naZmiane);
    if (!$('kafelki').children.length && !naZmiane.length) {
      const filtrAktywny = !$('biezace-czysc').hidden;
      $('kafelki').innerHTML = `<p class="pusto">${filtrAktywny ? 'Nic nie pasuje do filtrów — wyczyść je.' : esc($('kafelki').dataset.pustyTekst || 'Żadne zadanie nie jest w toku ani nie czeka na odbiór.')}${!filtrAktywny && mozeWyslac('zlecenie.utworzone') ? ' Dodasz je przyciskiem „+ Nowe”.' : ''}</p>`;
    }
    zlecBufor = new Map([...zlecBufor, ...naZmiane.map(z => [z.id, z])]);      // okno szczegółów pozycji czyta stąd
    if (okPoz.open) rysujPozycje();
    ladujZdjeciaLeniwie($('kafelki'));
    if (zaznaczZlecenie && wKartach.has(zaznaczZlecenie)) zaznaczZlecenie = null;      // checklista z karty — jej wiersza tu nie ma
    zaznaczZnalezione();
  }
  /* Blok „Zlecenia na tę zmianę” (W.zleceniaNaZmiane): wiersze jak na ekranie Zlecenia (te same akcje), na wierzchu to, co do zrobienia
     (po terminie, do odbioru, w toku, zaplanowane na dziś), a Odebrane i Przepadło w zwiniętej części. Pusty blok jest schowany. */
  let zakonczoneZmianyOtwarte = false, ostatniHtmlZmiany = null;     // ostatni HTML w zmiennej, nie w atrybucie DOM (bez duplikatu w pamięci)
  function rysujZleceniaZmiany(wiersze) {
    const blok = $('pulpit-zlecenia-zmiany'), el = $('lista-zlecen-zmiany');
    blok.hidden = !wiersze.length;
    const aktywne = wiersze.filter(z => z.otwarte || z.zaplanowane || z.doZamkniecia), koniec = wiersze.filter(z => !(z.otwarte || z.zaplanowane || z.doZamkniecia));
    $('licznik-zlecen-zmiany').innerHTML = aktywne.length ? `<span class="znacznik ${aktywne.some(z => z.poTerminie || z.zalegle) ? 'alarm' : 'neutral'}">${aktywne.length}</span>` : '';
    const html = aktywne.map(z => wierszZlecenia(z)).join('')
      + (koniec.length ? `<details class="zlecenia-zakonczone"${zakonczoneZmianyOtwarte ? ' open' : ''}><summary>Odebrane i przepadłe <span class="znacznik neutral">${koniec.length}</span></summary>
          <div class="lista-zmiany">${koniec.map(z => wierszZlecenia(z)).join('')}</div></details>` : '');
    if (ostatniHtmlZmiany === html) return;                // bez zmian — nie rysujemy od nowa (zdjęcia, przewinięcie, rozwinięte części)
    el.innerHTML = html;
    ostatniHtmlZmiany = html;
    przywrocRozwiniecia(el);
    ladujZdjeciaLeniwie(el);
  }
  $('lista-zlecen-zmiany').addEventListener('toggle', ev => {
    if (ev.target.classList && ev.target.classList.contains('zlecenia-zakonczone')) zakonczoneZmianyOtwarte = ev.target.open;
  }, true);
  $('filtry-biezace').addEventListener('change', ev => {
    const f = $('filtry-biezace');
    Object.assign(biezace, { dzial: f.dzial.value, osoba: f.osoba.value, spoznione: f.spoznione.checked });
    narysuj();
  });
  $('filtry-biezace').addEventListener('submit', ev => ev.preventDefault());
  $('biezace-czysc').addEventListener('click', () => { Object.assign(biezace, ZERO_BIEZACYCH); narysuj(); });

  /* Filtry i sortowanie pamiętane osobno dla każdej osoby w tej przeglądarce (2026-11-17): klucz hala.panel.filtry.<id osoby>.
     Wczytujemy raz po zalogowaniu osoby (zmiana osoby = jej własne ustawienia, nie poprzedniej), zapisujemy przy każdej zmianie
     przez użytkownika — nie przy wejściu z kafelka (np. „BHP”), bo to chwilowy skrót, nie wybór. Brak pamięci albo zły zapis
     = ustawienia domyślne; nic nie zmienia istniejących kluczy ani kolejki zapisów. */
  const dzialDomyslny = () => (mojeDzialy() ? W.MOJE_DZIALY : '');
  function zadbajOFiltry() {
    const ja = hala.pracownik && hala.pracownik.id;
    if (!ja || filtry.dlaOsoby === ja) return;
    filtry.dlaOsoby = ja;
    // Klucz jako literał „hala.panel.filtry.” + id (to samo co W.KLUCZ_FILTROW): test t_dostep pilnuje przedrostka „hala.” w kodzie.
    const zapis = W.filtryZPamieci(pamiec.czytaj('hala.panel.filtry.' + ja));
    Object.assign(filtry, { dzial: dzialDomyslny(), osoba: '', rodzaj: '', status: '', linia: '', maszyna: '', od: '', doDnia: '', spoznione: false,
                            sort: W.SORT_DOMYSLNY, okres: 2, pulpitSort: '' }, zapis || {});
    if (zapis && !zapis.dzial) filtry.dzial = '';                         // zapisane „wszystkie” zostaje „wszystkie” (kierownik działu: niżej)
    if (filtry.dzial === W.MOJE_DZIALY && !mojeDzialy()) filtry.dzial = '';
    filtry.dzial = W.dzialFiltra(filtry.dzial, mojeDzialy(), pelnyWgladZadan());
  }
  const zapiszFiltry = () => { const ja = hala.pracownik && hala.pracownik.id; if (ja) pamiec.zapisz('hala.panel.filtry.' + ja, W.filtryDoPamieci(filtry)); };
  /* Ile dni wstecz dociągnąć Zamknięte: Okres, a przy „Od dnia” — tyle, ile trzeba, żeby ta data była w pamięci. */
  function okresDni() {
    const z = filtry.od ? W.zakresDat(filtry.od, '') : null;
    return z && z.odMs !== null ? Math.max(2, Math.ceil((hala.teraz() - z.odMs) / 86400000)) : filtry.okres;
  }
  let probaStarszych = 0;
  async function wczytajStarsze(dni) {
    const od = new Date(hala.teraz() - dni * 86400000).toISOString();
    if (starsze.wczytuje || (starsze.od && starsze.od <= od)) return;
    starsze.wczytuje = true;
    try {
      const w = await hala.pobierzStan('zlecenie', { aktywne: 0, od, limit: 5000 });
      starsze = { od, lista: w.obiekty || [], wczytuje: false };
      const uciete = W.komunikatUciecia(w);
      if (uciete) komunikat('Odebrane zadania: ' + uciete, 'uwaga');
    } catch (e) { starsze.wczytuje = false; komunikat('Starszych zadań nie wczytano — ' + komunikatBledu(e), 'uwaga'); }
    narysuj();
  }
  function listaZOkresem(lista) {
    if (!wZamknietych() || okresDni() <= 2 || !starsze.od) return lista;
    const od = hala.teraz() - okresDni() * 86400000;
    const jest = new Set(lista.map(z => z.id));
    return lista.concat(starsze.lista.filter(z => !jest.has(z.id) && Date.parse(z.zmieniono || (z.dane || {}).czas_zlecenia) >= od));
  }
  /* D76: lider UR i kierownik KJ widzą domyślnie zlecenia swojego działu i to, co sam zlecił („Mój dział i moje”). Od 10.12
     (właściciel) hub oddaje kierownikowi działu tylko zadania jego działu i te z nim jako osobą — na liście działów zostają więc
     tylko jego działy, bez „wszystkie” (W.opcjeDzialu). Kierownik zakładu, Menedżer i Prezes — wszystkie działy jak dotąd. */
  // Test 19.12: przy pierwszym rysowaniu Pulpitu kontrakt bywa jeszcze null (wyścig startu) — wtedy jak bez działów.
  const mojeDzialy = () => { const z = Hala.dzialyKierownika(roleJa(), ((hala.kontrakt && hala.kontrakt.stale) || {}).dzialy || []); return z && z.length ? z : null; };
  const pelnyWgladZadan = () => roleJa().some(r => ['admin', 'kierownik', 'prezes', 'ekran'].includes(r));
  const opcjeDzialuHtml = (dz, moje) => W.opcjeDzialu(dz, moje, pelnyWgladZadan()).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
  function rysujFiltry(d) {
    const f = $('filtry-zlecen');
    const dz = (d.stale && d.stale.dzialy) || [];
    const moje = mojeDzialy();
    zadbajOFiltry();                    // domyślny dział raz na osobę (D76) albo to, co ta osoba zapamiętała (2026-11-17)
    filtry.dzial = W.dzialFiltra(filtry.dzial, moje, pelnyWgladZadan());   // np. „wszystkie” z Szukaj u kierownika działu
    const nowe = opcjeDzialuHtml(dz, moje);
    if (f.dzial.dataset.html !== nowe) { f.dzial.innerHTML = nowe; f.dzial.dataset.html = nowe; }
    if (f.dzial.value !== filtry.dzial) f.dzial.value = filtry.dzial;
    const rolaDzialu = filtry.dzial === W.MOJE_DZIALY ? dz.filter(x => (moje || []).includes(x.kod)).flatMap(x => x.role || [])
      : filtry.dzial ? ((dz.find(x => x.kod === filtry.dzial) || {}).role || []) : null;
    const osoby = (d.pracownicy || []).filter(p => p.aktywny !== false && (!rolaDzialu || (p.role || []).some(r => rolaDzialu.includes(r))))
      .filter(p => (p.role || []).some(r => dz.some(x => (x.role || []).includes(r))));
    const noweO = '<option value="">wszyscy</option>' + osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('');
    if (f.osoba.dataset.html !== noweO) { f.osoba.innerHTML = noweO; f.osoba.dataset.html = noweO; f.osoba.value = filtry.osoba; if (f.osoba.value !== filtry.osoba) filtry.osoba = ''; }
    // Osoba ustawiona z zewnątrz (wynik „Szukaj”) — pole ma pokazać to samo, co filtruje; nieznana na liście wraca do „wszyscy”.
    if (f.osoba.value !== filtry.osoba) { f.osoba.value = filtry.osoba; if (f.osoba.value !== filtry.osoba) filtry.osoba = ''; }
    $('filtr-okres').hidden = !wZamknietych();
    // P28 (audyt 10.12): daty „Od dnia / Do dnia” wygrywają z Okresem — pole wyszarzone z dopiskiem „wg dat”.
    const wgDat = !!(filtry.od || filtry.doDnia);
    f.okres.disabled = wgDat;
    $('filtr-okres-wg-dat').hidden = !wgDat;
    $('filtr-okres').title = wgDat ? 'Liczą się wpisane daty — wyczyść „Od dnia” i „Do dnia”, żeby wybrać okres' : '';
    const noweR = '<option value="">wszystkie</option>' + W.RODZAJE_ZADAN.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    if (f.rodzaj.dataset.html !== noweR) { f.rodzaj.innerHTML = noweR; f.rodzaj.dataset.html = noweR; }
    f.rodzaj.value = filtry.rodzaj;
    f.spoznione.checked = filtry.spoznione;
    f.okres.value = String(filtry.okres);
  }
  /* Pola z 2026-11-17 (status, linia, maszyna, daty, kolejność). Listy budujemy z wierszy tej zakładki (status — tylko te,
     które tam są; wybrana wartość zostaje na liście, żeby zapamiętany filtr nie był niewidocznym ukrywaniem listy). Linia —
     tylko przy kilku liniach (W.wieleLinii, jak wszędzie); maszyna zawężona do wybranej linii. */
  function rysujFiltryDodatkowe(d, zlecenia) {
    const f = $('filtry-zlecen');
    const sl = d.slowniki || {};
    const nazwyStatusow = W.nazwyStatusowFiltra((((hala.kontrakt || {}).obiekty || {}).zlecenie || {}).statusy);   // „Do odbioru”, „Odebrane” — jak plakietka w wierszu
    const kody = [...new Set(zlecenia.map(z => z.status).concat(filtry.status ? [filtry.status] : []))];
    const nS = '<option value="">wszystkie</option>' + kody.map(k => `<option value="${esc(k)}">${esc(nazwyStatusow[k] || k)}</option>`).join('');
    if (f.status.dataset.html !== nS) { f.status.innerHTML = nS; f.status.dataset.html = nS; }
    f.status.value = filtry.status;
    const wiele = W.wieleLinii(sl);
    $('filtr-linia').hidden = !wiele;
    if (!wiele && filtry.linia) filtry.linia = '';            // jedna linia = pole schowane, więc nie może też cicho filtrować
    const linie = Object.entries(sl.linie || {}).sort((a, b) => ((a[1] || {}).kolejnosc || 0) - ((b[1] || {}).kolejnosc || 0));
    const nL = '<option value="">wszystkie</option>' + linie.map(([k, l]) => `<option value="${esc(k)}">${esc((l || {}).nazwa || k)}</option>`).join('');
    if (f.linia.dataset.html !== nL) { f.linia.innerHTML = nL; f.linia.dataset.html = nL; }
    f.linia.value = filtry.linia;
    const maszyny = Object.entries(sl.maszyny || {}).filter(([k, m]) => !filtry.linia || (m || {}).linia === filtry.linia || k === filtry.maszyna)
      .sort((a, b) => String((a[1] || {}).nazwa || a[0]).localeCompare(String((b[1] || {}).nazwa || b[0]), 'pl'));
    $('filtr-maszyna').hidden = !maszyny.length;
    const nM = '<option value="">wszystkie</option>' + maszyny.map(([k, m]) => `<option value="${esc(k)}">${esc((m || {}).nazwa || k)}</option>`).join('');
    if (f.maszyna.dataset.html !== nM) { f.maszyna.innerHTML = nM; f.maszyna.dataset.html = nM; }
    f.maszyna.value = filtry.maszyna;
    const nK = W.SORTOWANIA.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    if (f.sort.dataset.html !== nK) { f.sort.innerHTML = nK; f.sort.dataset.html = nK; }
    f.sort.value = filtry.sort;
    f.sort.title = W.OPIS_KOLEJNOSCI_DOMYSLNEJ;
    if (f.od.value !== filtry.od) f.od.value = filtry.od;
    if (f.doDnia.value !== filtry.doDnia) f.doDnia.value = filtry.doDnia;
    return { dzial: Object.fromEntries(((d.stale && d.stale.dzialy) || []).map(x => [x.kod, x.nazwa])),
             osoba: Object.fromEntries((d.pracownicy || []).map(p => [p.id, p.nazwa])),
             rodzaj: Object.fromEntries(W.RODZAJE_ZADAN), status: nazwyStatusow,
             linia: Object.fromEntries(linie.map(([k, l]) => [k, (l || {}).nazwa || k])),
             maszyna: Object.fromEntries(Object.entries(sl.maszyny || {}).map(([k, m]) => [k, (m || {}).nazwa || k])) };
  }
  /* „N z M”, co jest aktywne i „Wyczyść filtry” — N po filtrach, M wszystkich w tej zakładce (przed filtrami wybieranymi przez osobę). */
  function rysujStanFiltrow(nazwy, n, m) {
    const aktywne = W.filtryAktywne(filtry, dzialDomyslny());
    $('filtry-licznik').textContent = W.licznikListy(n, m, { zOkresem: wZamknietych(), okres: filtry.okres, daty: !!(filtry.od || filtry.doDnia) });
    const opis = W.opisFiltrow(filtry, nazwy);
    stanListy = { opis, wszystkich: m };
    $('filtry-opis').textContent = opis.length ? `Aktywne: ${opis.join(' · ')}` : '';
    // Plakietka na wierzchu (też na telefonie, gdzie rząd pól się przewija): ile filtrów zawęża listę.
    $('filtry-aktywne').hidden = !aktywne || !opis.length;
    $('filtry-aktywne').textContent = opis.length === 1 ? '1 filtr' : `Filtry: ${opis.length}`;
    $('filtry-czysc').hidden = !aktywne;
    // Rzadkie pola (okres, linia, maszyna, daty): aktywny filtr nie może siedzieć w schowanym miejscu — „Więcej” otwiera się samo.
    const rzadkieAktywne = !!(filtry.linia || filtry.maszyna || filtry.od || filtry.doDnia || (wZamknietych() && okresDni() > 2));
    ustawRzadkie(rzadkieOtwarte || rzadkieAktywne);
  }
  let rzadkieOtwarte = false;
  function ustawRzadkie(otwarte) {
    $('filtry-rzadkie').classList.toggle('otwarte', otwarte);
    $('filtry-wiecej').setAttribute('aria-expanded', String(otwarte));
  }
  $('filtry-wiecej').addEventListener('click', () => {
    rzadkieOtwarte = $('filtry-wiecej').getAttribute('aria-expanded') !== 'true';
    ustawRzadkie(rzadkieOtwarte);
  });
  $('filtry-zlecen').addEventListener('change', ev => {
    const f = $('filtry-zlecen');
    Object.assign(filtry, { dzial: f.dzial.value, osoba: f.osoba.value, okres: +f.okres.value || 2, spoznione: f.spoznione.checked,
                            rodzaj: f.rodzaj.value, status: f.status.value, linia: f.linia.value, maszyna: f.maszyna.value,
                            od: f.od.value, doDnia: f.doDnia.value, sort: f.sort.value });
    // Zmiana linii zdejmuje maszynę z innej linii (lista maszyn jest zawężona do wybranej linii).
    if (ev.target === f.linia && filtry.linia && filtry.maszyna && ((hala.slowniki.maszyny || {})[filtry.maszyna] || {}).linia !== filtry.linia) filtry.maszyna = '';
    zapiszFiltry();
    if (wZamknietych() && okresDni() > 2) { probaStarszych = okresDni(); wczytajStarsze(okresDni()); }
    narysuj();
  });
  $('filtry-zlecen').addEventListener('submit', ev => ev.preventDefault());
  // „Wyczyść filtry” wraca do stanu wyjściowego (dział lidera UR i kierownika KJ — „mój dział i moje”, jak po pierwszym zalogowaniu); kolejność
  // Pulpitu to osobny wybór i zostaje.
  $('filtry-czysc').addEventListener('click', () => {
    Object.assign(filtry, { dzial: dzialDomyslny(), osoba: '', rodzaj: '', status: '', linia: '', maszyna: '', od: '', doDnia: '', spoznione: false, sort: W.SORT_DOMYSLNY, okres: 2 });
    zapiszFiltry();
    narysuj();
  });

  $('zlecenia-czysc').addEventListener('click', () => { if (Panel.widoki.czyszczenie) Panel.widoki.czyszczenie.otworz(); });

  /* Pusta lista „W toku” mówi też, co dalej (audyt 2026-11-09): kto może zlecać, dostaje wskazówkę o przycisku u góry. */
  let stanListy = { opis: [], wszystkich: null };   // z rysujStanFiltrow: włączone filtry po ludzku i ile jest w zakładce przed filtrami
  function pustaListaZlecenTekst(chipy) {
    const filtryAktywne = !!(filtry.dzial || filtry.osoba || filtry.rodzaj || filtry.spoznione || filtry.status || filtry.linia || filtry.maszyna || filtry.od || filtry.doDnia);
    const tekst = W.pustaListaZlecen(filtrZlecen, chipy, filtryAktywne, stanListy.opis, stanListy.wszystkich);
    return tekst;
  }
  /* §1d pkt 8 (właściciel 16.12): pusty stan = szara ikona (CSS .pusto), jedno zdanie i „+ Nowe zadanie” u tych, którzy mogą zlecać
     (ten sam przycisk co w menu „+ Nowe” — data-klik, wspólny naglowek.js). */
  function pustaListaZlecenHtml(chipy) {
    const filtryAktywne = !!(filtry.dzial || filtry.osoba || filtry.rodzaj || filtry.spoznione || filtry.status || filtry.linia || filtry.maszyna || filtry.od || filtry.doDnia);
    const nowe = filtrZlecen === 'otwarte' && !filtryAktywne && mozeWyslac('zlecenie.utworzone');
    return `<div class="pusto"><p>${esc(pustaListaZlecenTekst(chipy))}.</p>${nowe ? '<button type="button" class="odbierz pusto-nowe" data-klik="#nowe-zlecenie">+ Nowe zadanie</button>' : ''}</div>`;
  }
  /* Rozwinięcia sekcji <details> w wierszach listy Zleceń (Pozycje, Części, Nie mogę): klucz = id zlecenia + klasa sekcji. Zapisuje tylko to,
     co zrobiła osoba (klik w summary); domyślne otwarcie („Do odbioru” ma pozycje rozwinięte) działa jak dotąd, dopóki osoba nie zmieni. */
  const rozwiniecia = new Map();
  const kluczRozwiniecia = det => { const w = det.closest('[data-id]'); return w ? `${w.dataset.id}|${det.className}` : ''; };
  $('lista-zlecen').addEventListener('click', ev => {
    const sum = ev.target.closest('summary');
    const det = sum && sum.parentElement;
    if (!det || det.tagName !== 'DETAILS') return;
    const k = kluczRozwiniecia(det);
    if (k) rozwiniecia.set(k, !det.open);          // klik jeszcze nie przestawił `open` — stan po kliknięciu to przeciwieństwo
  });
  function przywrocRozwiniecia(korzen) {
    for (const det of korzen.querySelectorAll('details')) {
      const k = kluczRozwiniecia(det);
      if (k && rozwiniecia.has(k)) det.open = rozwiniecia.get(k);
    }
  }
  /* C4 (decyzja właściciela 11.12): nad „W toku” i „Do odbioru” przycisk „Odbierz wszystkie bez uwag (N)” — jak „Zatwierdź dostarczone (N)”
     w Panelu SP. Liczy tylko to, co widać na liście po filtrach (dział, osoba…), z prawem odbioru i przed końcem odbioru D88 (moznaOdebrac —
     zakres kierownika działu, Prezes tylko swoje) i bez uwag (W.bezUwagDoOdbioru: bez notatki, „Pilne”, „nie może”, z dowodami). Wysyła
     po kolei te same zlecenie.zamkniete co „Odbierz” w wierszu — hub sprawdza każde (uprawnienia, karencja). Potem jeden pasek „Cofnij”. */
  let doOdbioruBezUwag = [];
  function pokazPrzyciskBezUwag(wiersze) {
    const el = $('odbior-zbiorczy');
    if (!el) return;
    const kier = mozeWyslac('zlecenie.zamkniete');
    doOdbioruBezUwag = kier && (filtrZlecen === 'otwarte' || filtrZlecen === 'do-zamkniecia')
      ? wiersze.filter(z => z.bezUwag === true && z.doZamkniecia && z.moznaOdebrac).map(z => z.id) : [];
    const n = doOdbioruBezUwag.length;
    el.hidden = !n;
    const napis = `Odbierz wszystkie bez uwag (${n})`;
    if ($('odbierz-bez-uwag').textContent !== napis) $('odbierz-bez-uwag').textContent = napis;
  }
  $('odbierz-bez-uwag').addEventListener('click', async ev => {
    const b = ev.currentTarget;
    const ids = doOdbioruBezUwag.slice();
    if (!ids.length || b.disabled) return;
    const tytuly = ids.map(id => (zlecBufor.get(id) || {}).tytul).filter(Boolean);
    const lista = tytuly.slice(0, 6).join(', ') + (tytuly.length > 6 ? ` i ${tytuly.length - 6} innych` : '');
    const n = ids.length, j = n % 10, d = n % 100;
    const ile = `${n} ${n === 1 ? 'zadanie' : j >= 2 && j <= 4 && !(d >= 12 && d <= 14) ? 'zadania' : 'zadań'}`;
    if (!(await Panel.potwierdz(`Odebrać ${ile} bez uwag?`,
      `Zrobione bez „Pilne”, bez „nie może” i bez notatki ponad wymaganą, z kompletem dowodów: ${lista}. Resztę obejrzyj pojedynczo.`, `Odbierz (${ids.length})`))) return;
    b.disabled = true;
    const wpisy = [];
    let bledy = 0;
    try {
      for (const id of ids) {
        const z = zlecBufor.get(id);
        if (!z || !z.bezUwag || !z.doZamkniecia || !z.moznaOdebrac) continue;       // ktoś w międzyczasie zwrócił, odebrał albo minęła karencja
        try {
          const przed = hala.obiekt('zlecenie', id);
          wpisy.push({ zd: await hala.zapisz('zlecenie.zamkniete', id, {}), przed });
        } catch (e) { bledy += 1; }
      }
    } finally { b.disabled = false; }
    const tekst = `Odebrane: ${wpisy.length}.`;
    const pasek = wpisy.length && window.HalaDzialania && window.HalaDzialania.zaproponujCofniecieWielu
      ? window.HalaDzialania.zaproponujCofniecieWielu(hala, wpisy, { tekst, komunikat, cofnieto: t => komunikat(t, 'ok') }) : false;
    if (bledy) komunikat(`Odebrane: ${wpisy.length}, nie udało się: ${bledy} — odbierz je pojedynczo.`, 'blad');
    else if (!pasek && wpisy.length) komunikat(tekst, 'ok');
  });
  let ostatniHtmlListy = null;
  function rysujZlecenia(d, lista) {
    for (const b of document.querySelectorAll('#tryb-zlecen [data-tryb]')) b.setAttribute('aria-pressed', String(b.dataset.tryb === trybZlecen));
    for (const b of document.querySelectorAll('#filtr-zlecen [data-filtr]')) b.setAttribute('aria-pressed', String(b.dataset.filtr === filtrZlecen));
    // D60 (właściciel 2026-10-14: „oznaczaj rodzaje zleceń, a nie dziel je na kategorie — wszystko z tego jest zadaniem”):
    // dwa tryby — Zadania (jedna lista wszystkich rodzajów, znacznik + filtr „Rodzaj”) i Zapisane (wszystkie wzory, także
    // checklisty lidera, wcześniej w Administracji). Zgłoszenia, narzędzia i BHP — wiersze z zgloszenia.js.
    const ZG = Panel.widoki.zgloszenia;
    for (const t of ['biezace', 'stale', 'kalendarz']) $(`zlecenia-${t}`).hidden = trybZlecen !== t;
    ustawNowe(true);
    $('zlecenia-czysc').hidden = !(trybZlecen === 'biezace' && Panel.widoki.czyszczenie && Panel.widoki.czyszczenie.dostepne());
    // D71: 📅 Kalendarz — miesiąc zleceń stałych i zaplanowanych (kalendarz.js).
    if (trybZlecen === 'kalendarz') {
      if (Panel.widoki.kalendarz) Panel.widoki.kalendarz.rysuj(d, lista);
      return;
    }
    if (trybZlecen === 'stale') {
      if (Panel.widoki.checklisty) Panel.widoki.checklisty.rysuj();
      if (Panel.widoki.stale) Panel.widoki.stale.rysuj(d);
      zaznaczZnalezioneZapisane();
      return;
    }
    rysujFiltry(d);
    const zlecenia = W.zlecenia({ zlecenia: listaZOkresem(lista), slowniki: d.slowniki, pracownicy: d.pracownicy, stale: d.stale,
                                  teraz: d.teraz, filtr: filtrZlecen === 'otwarte' ? 'w-toku' : filtrZlecen, ja: hala.pracownik }).map(z => Object.assign(z, { html: wierszZlecenia(z) }));
    // Zgłoszenia, narzędzia i BHP czekające na kierownika są w „W toku” i w „Do odbioru”; Przepadło ich nie dotyczy.
    const inne = !ZG ? [] : filtrZlecen === 'otwarte' || filtrZlecen === 'do-zamkniecia' ? ZG.wiersze(d, 'do-zamkniecia') : filtrZlecen === 'zamkniete' ? ZG.wiersze(d, 'zamkniete') : [];
    const fm = Object.assign({}, filtry, { mojeDzialy: mojeDzialy() || [], ja: hala.pracownik && hala.pracownik.id });
    // Kolejność (właściciel 2026-12-17): zawsze po dacie zlecenia — „Od najnowszych” (domyślnie) albo „Od najstarszych”; M = wszystko w tej zakładce.
    const nazwyFiltrow = rysujFiltryDodatkowe(d, zlecenia);
    const wiersze = W.sortujWgDaty(W.polaczZadania(W.filtrujZlecenia(zlecenia, fm), W.filtrujZlecenia(inne, fm)), filtry.sort);
    rysujStanFiltrow(nazwyFiltrow, wiersze.length, zlecenia.length + inne.length);
    pokazPrzyciskBezUwag(wiersze);
    // Zamknięte starsze niż 2 dni (Okres albo „Od dnia”) — dociągamy raz; po błędzie nie ponawiamy w pętli rysowania.
    if (wZamknietych() && okresDni() > 2 && okresDni() > probaStarszych) { probaStarszych = okresDni(); wczytajStarsze(okresDni()); }
    // Liczby na chipach — kierownik widzi od razu, ile jest w toku (⏰ ile po terminie) i ile czeka na niego (także
    // zgłoszenia, narzędzia i BHP). Po terminie, przepadłe (D35) i pilne BHP — chip na czerwono.
    const chipy = W.chipyZlecen(lista, d.teraz, ZG ? ZG.liczby() : null);
    for (const c of chipy) {
      const b = document.querySelector(`#filtr-zlecen [data-filtr="${c.filtr}"]`);
      if (!b) continue;
      const tresc = esc(c.napis) + (c.po ? ` · ${ik('zegar', 14).replace('class="ik"', 'class="ik bez-odstepu"')}${c.po}` : '');
      if (b.dataset.tresc !== tresc) { b.innerHTML = tresc; b.dataset.tresc = tresc; }
      b.title = c.po ? `${c.po} po terminie` : '';
      b.classList.toggle('spoznione', c.alarm);
    }
    zlecBufor = new Map(zlecenia.map(z => [z.id, z]));
    if (okPoz.open) rysujPozycje();                      // okno pozycji odświeża się razem z listą (zlecenie odebrane → zamyka się)
    // Właściciel 2026-11-24: rozwinięta historia/pozycje checklisty nie może się zwijać przy odświeżeniu listy (co kilka sekund, zdarzenia
    // na żywo). Stan rozwinięcia pamiętamy po id zlecenia i rodzaju sekcji (rozwinął/zwinął osoba — kliknięcie w summary) i przywracamy po rysowaniu.
    // Lista bez zmian nie jest rysowana od nowa (bez migotania i bez gubienia przewinięcia wewnątrz wiersza).
    const htmlListy = wiersze.map(w => w.html).join('') || pustaListaZlecenHtml(chipy);
    // Ostatni HTML w zmiennej, nie w atrybucie DOM (audyt kodu 2026-11-30, P6): przy „Odebrane” z długim okresem to megabajty kopiowane przy każdym zdarzeniu.
    const listaEl = $('lista-zlecen');
    if (ostatniHtmlListy !== htmlListy) {
      listaEl.innerHTML = htmlListy;
      ostatniHtmlListy = htmlListy;
      przywrocRozwiniecia(listaEl);
      // Zdjęcia ładują się leniwie tylko po faktycznym przerysowaniu (obrazki z zachowanego DOM już mają src).
      ladujZdjeciaLeniwie(listaEl);
    }
    zaznaczZnalezione();
  }

  /* Zdjęcia na liście Zleceń ładują się dopiero, gdy trafią na ekran (IntersectionObserver). Zwinięte „Pozycje” zamkniętej
     checklisty nie mają układu, więc ich zdjęcia ruszają dopiero po rozwinięciu — długa lista Zamkniętych nie ciągnie setek plików. */
  const obserwatorZdjec = typeof IntersectionObserver === 'function' ? new IntersectionObserver(wpisy => {
    for (const w of wpisy) {
      if (!w.isIntersecting) continue;
      const e = w.target;
      obserwatorZdjec.unobserve(e);
      zaladujZdjecie(e);
    }
  }, { rootMargin: '200px' }) : null;
  /* Zdjęcie dochodzi do huba po zdarzeniu (telefon wysyła najpierw zapis, potem plik), a słaby zasięg też bywa chwilowy — jedno
     ładowanie z błędem zostawiłoby pustą miniaturę do następnego przerysowania. Ponawiamy po 15 s i po 60 s (tylko gdy obrazek nadal jest na stronie). */
  const PONOWIENIA_ZDJEC_MS = [15000, 60000];
  function zaladujZdjecie(e, proba) {
    const n = proba || 0;
    hala.adresPliku(e.dataset.plik).then(u => { e.src = u; }).catch(() => {
      if (n < PONOWIENIA_ZDJEC_MS.length) setTimeout(() => { if (e.isConnected && !e.getAttribute('src')) zaladujZdjecie(e, n + 1); }, PONOWIENIA_ZDJEC_MS[n]);
    });
  }
  function ladujZdjeciaLeniwie(korzen) {
    for (const e of korzen.querySelectorAll('img[data-plik]')) {
      if (obserwatorZdjec) obserwatorZdjec.observe(e);
      else zaladujZdjecie(e);
    }
  }

  // Zlecenia z ostatniego rysowania listy — okno szczegółów pozycji czyta stąd (i odświeża się razem z listą).
  let zlecBufor = new Map();
  const okPoz = $('okno-pozycji-zlecenia');
  let pozOtwarta = null;
  /* Wiersz zlecenia na jednej liście (D60: znacznik rodzaju; zadanie dla kierownika — „▶ Wykonaj”). */
  const zdjeciaWiersza = (ids, etykieta, podpis) => ids.length ? `<div class="zdjecia"><span class="slaby">${esc(etykieta)}</span>${ids.map(id =>
    `<button type="button" class="miniatura" data-zdjecie="${esc(id)}" data-podpis="${esc(podpis)}" aria-label="Powiększ zdjęcie"><img data-plik="${esc(id)}" alt=""></button>`).join('')}</div>` : '';
  /* Akcje wiersza zlecenia (Panel). Audyt 2026-11-09: do ośmiu równorzędnych przycisków w kolumnie (Wykonaj, Przekaż, Rozdziel,
     Zmień, Zleć teraz, Odbierz, Zwróć, Odwołaj, Do zapisanych). Teraz: jedna GŁÓWNA czynność wynikająca ze stanu (Odbierz / Zleć teraz /
     Wykonaj / Przekaż), obok niej najwyżej jedna najczęstsza, reszta pod „Więcej”. Uprawnienia bez zmian — każdy przycisk
     pojawia się pod tym samym warunkiem co dotąd (serwer i tak je egzekwuje). */
  const wiecejOtwarte = new Set();
  const krokiZlecenia = (status, id) => (window.HalaZlecenia && window.HalaZlecenia.krokiStatusu
    ? window.HalaZlecenia.krokiStatusu(status, !!((hala.obiekt('zlecenie', id) || {}).dane || {}).przyjal) : '');   // test nocny 20.12: bez przyjęcia „Przyjęte” nie świeci
  /* Okno Historia (wspólne, dzialania.js) + pasek kroków Nowe → Przyjęte → Do odbioru → Odebrane pod numerem zlecenia (R-4: paska nie ma
     już na liście, więc jest tu). Okno otwiera się od razu (wpisy dochodzą po chwili), dlatego pasek można wstawić zaraz po wywołaniu. */
  function pokazHistorie(id) {
    if (!window.HalaDzialania) return;
    const z = hala.obiekt('zlecenie', id);
    window.HalaDzialania.historia(hala, 'zlecenie', id);
    const okno = document.getElementById('hala-dzialania-okno');
    const pod = okno && okno.open && okno.querySelector('.hala-okno-opis');
    const kroki = z ? krokiZlecenia(z.status, z.id) : '';
    if (pod && kroki && !okno.querySelector('.hala-kroki')) pod.insertAdjacentHTML('afterend', kroki);
  }
  /* K-P5 (wybór właściciela 2026-12-07): przyciski z napisem nie mają ikon (dotąd ikonę miały tylko „Wykonaj”, „Zmień” i „Do zapisanych”,
     a „Odbierz”, „Zwróć”, „Historia” nie). Ikony zostają w menu, na przyciskach bez napisu i przy „Czeka na Ciebie”; szewron przy „Więcej”
     to znak rozwijania, nie ikona czynności. */
  function akcjeZlecenia(z, { zrob, kier, stale }) {
    const p = (akcja, napis, klasa, title) => `<button type="button" class="maly${klasa ? ` ${klasa}` : ''}" data-akcja="${akcja}"${title ? ` title="${esc(title)}"` : ''}>${napis}</button>`;
    const glowne = [], obok = [], reszta = [];
    if (zrob) glowne.push(p('wykonaj', 'Wykonaj', 'odbierz'));   // §1d: w wierszu obrys, nie pomarańcz (jeden pomarańczowy na ekran)
    const przekaz = z.dzialania.przekaz ? p('przekaz', 'Przekaż', z.doKierownika ? 'odbierz' : '') : '';
    const rozdziel = z.dzialania.rozdziel ? p('rozdziel', 'Rozdziel') : '';
    if (z.doKierownika && przekaz) { glowne.push(przekaz); if (rozdziel) obok.push(rozdziel); } else reszta.push(przekaz, rozdziel);
    const edytuj = kier && z.moznaEdytowac && mozeWyslac('zlecenie.edytowane')
      ? p('edytuj', 'Zmień', '', 'Popraw treść, opis, pozycje, godziny — także w zapisanym zadaniu') : '';
    if (z.moznaZmienic) { glowne.push(p('zlec-teraz', 'Zleć teraz', 'odbierz', 'Zleć od razu — dział dostanie powiadomienie')); reszta.push(p('zmien-plan', 'Zmień')); }
    if (kier && z.doZamkniecia && z.moznaOdebrac) {
      // D87: checklista oddana pozycja po pozycji — „Odbierz całą” (albo resztę, gdy część już odebrana) i „Zwróć całą”.
      const lista = z.status === 'wykonane' && z.mozeOdbieracPozycje;
      // K-P8 (wybór właściciela 2026-12-07): przy zleceniu odrzuconym „Nie mogę” przycisk nazywa się „Zakończ zlecenie” — samo „Zamknij”
      // brzmiało jak zamknięcie okna, a kończy zlecenie (zdarzenie to samo: zlecenie.zamkniete).
      // H-06 (decyzja właściciela 2026-12-12): „Zwróć” zawsze po lewej, „Odbierz” po prawej — w wierszu, w pozycjach i w oknie
      // (dotąd w wierszu Odbierz stało pierwsze, a w odbiorze listy na telefonie drugie). Kolejność w znacznikach = kolejność na ekranie.
      // D88 bez zmian: w karencji „Zwróć” nie ma (zwrotDozwolony === false) — zostaje samo „Odbierz”, po prawej (panel.css).
      if (z.zwrotDozwolony !== false) glowne.push(p('zwroc', lista ? 'Zwróć całą' : 'Zwróć'));
      // 15.12 (właściciel: nic nie łamie się na 2 linie): dłuższy napis niż „Odbierz” dostaje na telefonie cały wiersz (panel.css, .dlugi).
      const napisOdbioru = z.status !== 'wykonane' ? 'Zakończ zadanie' : lista ? (z.odbior && z.odbior.odebrane > 0 ? 'Odbierz resztę' : 'Odbierz całą') : 'Odbierz';
      glowne.push(p('zamknij', napisOdbioru, napisOdbioru === 'Odbierz' ? 'odbierz' : 'odbierz dlugi'));   // 12.12: w wierszu zwykły przycisk z ciemną ramką — pomarańcz tylko „+ Nowe” i „Odbierz wszystkie bez uwag”
    }
    // Audyt ról 2026-11-09 (D80): „Odwołaj” tylko tam, gdzie kontrakt pozwala roli (zlecenie.anulowane — kierownik zakładu
    // i admin). Lider Utrzymania Ruchu i Kierownik Kontroli Jakości widzieli przycisk, a hub odpowiadał 403.
    const anuluj = z.moznaAnulowac && mozeWyslac('zlecenie.anulowane') ? p('anuluj', 'Odwołaj') : '';
    // 1.47.0: „Codzienna notatka z postępu” — postęp dopisuje wykonawca, a w Panelu także kierownik zakładu i Menedżer (hub: R4).
    reszta.push(z.codziennie && z.codziennie.postep && z.codziennie.otwarte && mozeWyslac('zlecenie.postep')
      ? p('postep-dzis', 'Dodaj postęp', '', 'Notatka z postępu — widać ją w historii zadania') : '');
    // 1.44.0: Prezes zapisuje tylko zlecenia dla Kierownika zakładu (hub odrzuca inne działy).
    const zapisz = stale && !z.stale && !z.zaplanowane && (!Hala.jestPrezesem(roleJa()) || z.dzial === 'kierownik')
      ? p('jako-stale', 'Do zapisanych', '', 'Zapisz, żeby zlecać je znowu (pojedynczo albo według harmonogramu)') : '';
    // Bez czynności głównej (zlecenie czeka na dział) najczęstsze jest poprawienie treści — „Zmień” zostaje na wierzchu.
    const widoczne = glowne.concat(obok);
    // „Historia” (właściciel 2026-11-18, wzór: „Przebieg” w GK Trasy): oś zdarzeń zlecenia — kto i kiedy zlecił, przyjął, zrobił, odebrał,
    // zwrócił, pozycje, zatwierdzenie automatyczne, odwołanie. Dla tych, którzy odbierają (kierownik zakładu, admin, kierownik działu swój).
    // Na zamkniętych i odwołanych — od razu na wierzchu; przy zleceniach z własnymi przyciskami — pod „Więcej”. Okno to samo co klik w tytuł.
    const historia = kier && z.prawoWgladu && !z.zaplanowane ? p('historia', 'Historia', '', 'Przebieg zadania: kto i kiedy, notatki i zdjęcia') : '';
    if (historia && !z.otwarte && !z.doZamkniecia) widoczne.push(historia); else reszta.push(historia);
    if (!widoczne.length && edytuj) widoczne.push(edytuj); else reszta.push(edytuj);
    const ukryte = reszta.concat(anuluj, zapisz).filter(Boolean);
    if (ukryte.length === 1 && widoczne.length < 2) return widoczne.concat(ukryte).join('');   // dwa widoczne to komplet — reszta pod „Więcej”
    if (!ukryte.length) return widoczne.join('');
    const otwarte = wiecejOtwarte.has(z.id);
    return widoczne.join('') + p('wiecej', `Więcej${ik(otwarte ? 'szewron-gora' : 'szewron-dol', 14).replace('class="ik"', 'class="ik po"')}`, 'wiecej').replace('<button ', `<button aria-expanded="${otwarte}" `)
      + (otwarte ? ukryte.join('') : '');
  }
  /* Przyciski Odbierz / Zwróć przy ZROBIONEJ pozycji (albo znacznik „Odebrana”) — jedno miejsce dla wiersza zlecenia („Do odbioru”) i dla rozwiniętej
     karty obchodu (checklista jeszcze nie oddana, właściciel 2026-11-18). `wolno` = czy ta osoba może teraz odbierać; zwrot ukryty w karencji D88. */
  function przyciskiPozycjiHtml(z, p, wolno) {
    if (!wolno || p.stan === 'czeka') return '';
    return p.odebrana ? `<span class="znacznik ok poz-odebrana" title="${esc(p.odebranaPrzez ? `Odebrana przez ${p.odebranaPrzez}${p.odebranaGodz ? `, ${p.odebranaGodz}` : ''}` : 'Odebrana')}">Odebrana</span>`
      : `<span class="poz-przyciski">${z.zwrotDozwolony === false ? '' : `<button type="button" class="maly" data-akcja="poz-zwroc" data-pozycja="${esc(p.id)}" title="Wróci do działu tylko ta pozycja" aria-label="Zwróć: ${esc(p.nazwa)}">Zwróć</button>`}<button type="button" class="maly odbierz" data-akcja="poz-odbierz" data-pozycja="${esc(p.id)}" title="Odbierz tę pozycję" aria-label="Odbierz: ${esc(p.nazwa)}">Odbierz</button></span>`;   // H-06: Zwróć po lewej, Odbierz po prawej
  }
  /* Dowody jednej pozycji checklisty (kto i kiedy, notatka, zdjęcia, powód pominięcia) — tylko odczyt. Ten sam kod w wierszu zlecenia
     (Do odbioru, wgląd w zamknięte) i w podglądzie pozycji w karcie obchodu na Pulpicie. */
  function dowodyPozycji(z, p) {
      const sz = p.szczegoly, zdjecia = zdjeciaWiersza;
      const kto = sz.kto ? esc(sz.kto) : sz.automat ? 'automatycznie (czynność w aplikacji)' : '';
      const kiedy = sz.godz ? `${sz.godz}${sz.data && sz.data !== W.dataKrotka(hala.teraz()) ? `, ${sz.data}` : ''}` : '';
      const linia = [p.stan === 'pominieta' ? 'Pominięta' : 'Zrobiona', kto ? `przez ${kto}` : '', kiedy ? esc(kiedy) : ''].filter(Boolean).join(' ');
      return `<div class="poz-dowody"><span class="slaby">${linia}</span>${p.stan === 'pominieta' ? ` <span class="tekst-alarm">— nie mogę: ${p.powod ? esc(p.powod) : 'bez powodu'}</span>` : ''}${
        sz.notatka ? `<div class="poz-notatka">${ik('notatka', 14)} ${esc(sz.notatka)}</div>` : ''}${
        sz.zdjecia.length ? zdjecia(sz.zdjecia, '', [p.nazwa, z.tytul, sz.kto].filter(Boolean).join(' · ')) : ''}</div>`;
    }
  /* P-27 (b), (c) — wydanie 2026-12-07: linia, maszyna i osoba to JEDEN element wiersza, a kropka „·” jest przyklejona twardą spacją
     do słowa PRZED nią — przy zawijaniu zostaje na końcu linii („Linia 1 · WT-01 ·” / „Tomasz Wójcik”), nigdy na początku następnej.
     Ikony „wymagane zdjęcie / notatka / skan” stoją w jednej grupie bez łamania i są przyklejone do ostatniego słowa — na telefonie
     nie spadają same do osobnej linii. Sam tekst i ikony te same co dotąd (oddzielały je odstępy elementów, teraz spacje). */
  // Audyt czytelności 2026-12-09: przy ikonie wymagania krótki podpis („zdjęcie”, „notatka”, „skan”) — dymek title na telefonie nie działa.
  function miejsceIWymagania(z) {
    const czesci = [z.liniaNazwa, z.maszyna, z.kto || (z.wykonawca ? `dla: ${z.wykonawca}` : '')].filter(Boolean).map(esc);
    const ikony = [
      z.wymagajZdjecia ? `<span title="${z.zdjecia.length ? 'Dział dodał zdjęcie' : 'Dział musi dodać zdjęcie'}">${ik('aparat')}<span class="wym-napis">zdjęcie</span>${z.zdjecia.length ? ik('haczyk', 14) : ''}</span>` : '',
      z.wymagajNotatki ? `<span title="${z.notatka ? 'Dział napisał notatkę' : 'Dział musi napisać notatkę'}">${ik('notatka')}<span class="wym-napis">notatka</span>${z.notatka ? ik('haczyk', 14) : ''}</span>` : '',
      z.wymagajSkanu ? `<span title="${z.zeskanowano ? 'Dział zeskanował kod QR maszyny' : 'Dział musi zeskanować kod QR maszyny'}">${ik('skan')}<span class="wym-napis">skan</span>${z.zeskanowano ? ik('haczyk', 14) : ''}</span>` : ''
    ].join('');
    if (!czesci.length && !ikony) return '';
    const grupa = ikony ? `<span class="wymagania-zlecenia">${ikony}</span>` : '';
    let tekst = czesci.join('\u00a0· ');
    if (grupa && tekst) {
      // Przeglądarka łamie przed ikoną mimo twardej spacji — ostatnia część (zwykle osoba) i ikony w jednym kawałku bez łamania;
      // bardzo długa ostatnia część (np. nazwa maszyny bez osoby) — tylko jej ostatnie słowo, żeby nie wypchnąć wiersza na telefonie.
      const ostatnia = czesci[czesci.length - 1];
      const i = ostatnia.length <= 40 ? tekst.length - ostatnia.length - 1 : tekst.lastIndexOf(' ');
      tekst = `${tekst.slice(0, i + 1)}<span class="bez-lamania">${tekst.slice(i + 1)}\u00a0${grupa}</span>`;
    } else tekst += grupa;
    return `<span class="miejsce-zlecenia">${tekst}</span>`;
  }
  /* 1.47.0 (właściciel 2026-12-15): plakietki zadania z odległym terminem — „Przypomina codziennie”, „Postęp dziś: jest / brak”
     (Hala.plakietkiCodzienne — te same słowa i kolory w GK Produkcja, UR i KJ). Brak postępu to „uwaga”, nie alarm. */
  function plakietkiCodziennie(z) {
    return (Hala.plakietkiCodzienne ? Hala.plakietkiCodzienne(z.codziennie) : []).map(x =>
      `<span class="znacznik ${x.klasa}" title="${esc(x.title)}">${ik(x.ikona, 14)}${esc(x.tekst)}</span>`).join('');
  }
  function wierszZlecenia(z) {
    const kier = mozeWyslac('zlecenie.zamkniete');
    const stale = mozeZapisacStale();
    const zdjecia = zdjeciaWiersza;
    const ja = hala.pracownik && hala.pracownik.id;
    const zrob = z.rodzaj === 'kierownik' && z.otwarte && ((hala.pracownik && hala.pracownik.role) || []).some(r => r === 'kierownik' || r === 'admin')
      && (!z.wykonawcaId || z.wykonawcaId === ja);
    const rodzajNapis = (z.checklista ? `${ik('lista', 14)}Zadanie cykliczne ${z.checklista.gotowe}/${z.checklista.wszystkie}` : W.nazwaRodzaju(z.rodzaj));
    // 2026-10-27: postęp maszyn „▣ 2/7 maszyn” z paskiem — kierownik widzi, ile maszyn jest już sprawdzonych.
    const maszynyPasek = z.maszynyPostep ? `<span class="postep-maszyn${z.maszynyPostep.gotowe === z.maszynyPostep.wszystkie ? ' pelny' : ''}" style="--p:${z.maszynyPostep.proc}%"
      title="Zeskanowane maszyny">${ik('skan', 14)}${z.maszynyPostep.gotowe}/${z.maszynyPostep.wszystkie} maszyn</span>` : '';
    // D67: pozycje checklisty — kierownik widzi, co odhaczone, co pominięte (z powodem) i co zostało.
    // D87 (właściciel 2026-11-17): przy odbiorze (zlecenie „wykonane” z checklistą) każda pozycja ma na wierszu swoje dowody
    // (kto i kiedy, notatka, zdjęcia, powód pominięcia) i własne przyciski Odbierz / Zwróć — odbiór nie wymaga już wchodzenia w okno.
    const ZNAK = { wykonana: '✓', pominieta: '–', czeka: '○' };
    // Do odbioru każda pozycja jest przyciskiem: okno ze szczegółami (zdjęcie, notatka, kto i kiedy) — kierownik ocenia wykonanie.
    const klik = z.doZamkniecia;
    const poz = kier && z.moznaOdebrac && z.mozeOdbieracPozycje && mozeWyslac('zlecenie.pozycja_odebrana');
    // Wgląd w ZAMKNIĘTĄ checklistę (właściciel 2026-11-18): kto i kiedy, notatka, zdjęcia, powód pominięcia — tylko do odczytu, bez
    // Odbierz/Zwróć. Dla tych, którzy odbierają (kierownik zakładu, admin; lider UR i kierownik KJ tylko swój dział — prawoOdbioru); ekran nie.
    const wglad = kier && z.prawoWgladu && !z.doZamkniecia && z.pozycje.length > 0 && !z.otwarte;
    const pokazDowody = p => p.stan !== 'czeka' && ((klik && poz) || wglad);
    const dowody = p => dowodyPozycji(z, p);
    const przyciskiPozycji = p => przyciskiPozycjiHtml(z, p, poz);
    const liPozycji = p => `<li class="stan-${esc(p.stan)}${p.odebrana ? ' odebrana' : ''}${p.niewykonana ? ' niewykonana' : ''}"><div class="poz-wiersz">${klik ? `<button type="button" class="pozycja-otworz" data-akcja="pozycja" data-pozycja="${esc(p.id)}" title="Szczegóły pozycji: zdjęcie, notatka, kto i kiedy">` : ''}<span aria-hidden="true">${p.odebrana ? ik('ok-kolo', 16) : znakIk(ZNAK[p.stan])}</span> ${p.godz || p.od ? `<span class="slaby">${esc(p.od ? (p.godz ? `${p.od}–${p.godz}` : `od ${p.od}`) : p.godz)}</span> ` : ''}${esc(p.nazwa)}${p.maszynyPostep ? ` <span class="postep-maszyn mala${p.maszynyPostep.gotowe === p.maszynyPostep.wszystkie ? ' pelny' : ''}">${ik('skan', 12)}${p.maszynyPostep.gotowe}/${p.maszynyPostep.wszystkie}</span>` : ''}${p.poprawiona && !p.odebrana ? ' <span class="znacznik info" title="Dział poprawił pozycję po zwrocie">poprawiona</span>' : ''}${p.niewykonana ? ' <span class="znacznik alarm" title="Zmiana zamknięta bez tej pozycji">niewykonana</span>' : ''}${klik ? `${p.szczegoly.zdjecia.length ? ` <span class="pozycja-znacznik" title="Jest zdjęcie">${ik('aparat', 14)}${p.szczegoly.zdjecia.length > 1 ? p.szczegoly.zdjecia.length : ''}</span>` : ''}${p.szczegoly.notatka ? ` <span class="pozycja-znacznik" title="Jest notatka">${ik('notatka', 14)}</span>` : ''}<span class="pozycja-strzalka" aria-hidden="true">${ik('szewron-prawo', 14)}</span></button>` : ''}${przyciskiPozycji(p)}</div>${p.opis ? `<div class="slaby opis-pozycji">${esc(p.opis)}</div>` : ''}${pokazDowody(p) ? dowody(p) : p.powod ? ` <span class="slaby">— pominięte: ${esc(p.powod)}</span>` : ''}${p.uwagi && !pokazDowody(p) ? ` <span class="slaby">— ${esc(p.uwagi)}</span>` : ''}${p.zwrot ? `<div class="poz-zwrot tekst-alarm">${ik('powtarzaj', 14)} Zwrócona do działu${p.zwrot.kto ? ` (${esc(p.zwrot.kto)}${p.zwrot.godz ? `, ${esc(p.zwrot.godz)}` : ''})` : ''}: ${esc(p.zwrot.uwagi)}</div>` : ''}</li>`;
    const naglowekPozycji = z.odbior && z.doZamkniecia && z.status === 'wykonane'
      ? `Pozycje (${z.odbior.odebrane}/${z.odbior.wszystkie} odebrane)` : `Pozycje (${z.checklista ? z.checklista.gotowe : 0}/${z.checklista ? z.checklista.wszystkie : 0})${wglad ? ' — kto, kiedy, notatki i zdjęcia' : ''}`;
    /* P14 (audyt 10.12, decyzja właściciela): na telefonie odbiór zadania cyklicznego zaczyna się od „Odbierz całą / Zwróć całą” NAD
       pozycjami (dawniej ~2 ekrany przewijania pod 7 × Odbierz/Zwróć), pozycje są zwinięte pod „Pozycje (…)”, a „Zrobiona przez …” stoi
       w wierszu pozycji nad jej przyciskami (CSS .odbior-u-gory). Te same przyciski (data-akcja), na komputerze bez zmian. */
    const telefon = !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches);
    const odbiorListy = kier && z.doZamkniecia && z.moznaOdebrac && z.status === 'wykonane' && z.mozeOdbieracPozycje && z.pozycje.length > 0;
    const odbiorGora = odbiorListy && telefon
      ? `<div class="odbior-calej">${z.zwrotDozwolony !== false ? '<button type="button" class="maly" data-akcja="zwroc">Zwróć całą</button>' : ''}<button type="button" class="maly odbierz" data-akcja="zamknij">${z.odbior && z.odbior.odebrane > 0 ? 'Odbierz resztę' : 'Odbierz całą'}</button></div>` : '';
    /* B1 (decyzja właściciela 11.12, „Zwiń + Odbierz wszystkie”): zadanie cykliczne do odbioru z WSZYSTKIMI pozycjami zrobionymi (bez pominiętych
       i niewykonanych) ma pozycje zwinięte do jednej linii „7/7 zrobione” — obok stoją „Odbierz całą / Zwróć całą”. Rozwinięcie (klik) pokazuje
       pozycje z Odbierz/Zwróć jak dotąd i zostaje zapamiętane (przywrocRozwiniecia). Pozycja z kłopotem (pominięta, niewykonana) — rozwinięte. */
    const wszystkieZrobione = odbiorListy && z.pozycje.every(p => p.stan === 'wykonana');
    const naglowekZwiniety = wszystkieZrobione
      ? `${ik('haczyk', 14)}${z.pozycje.length}/${z.pozycje.length} zrobione${z.odbior && z.odbior.odebrane ? `, ${z.odbior.odebrane} odebrane` : ''} · rozwiń, by odbierać pojedynczo` : '';
    const pozycje = z.pozycje.length ? `<details class="pozycje-zlecenia${wszystkieZrobione ? ' zrobione-wszystkie' : ''}"${z.doZamkniecia && !telefon && !wszystkieZrobione ? ' open' : ''}><summary>${naglowekZwiniety || naglowekPozycji}</summary>
      <ul>${z.pozycje.map(liPozycji).join('')}</ul></details>` : '';
    return `
      <article class="zlecenie ${z.pilne ? 'pilne' : ''} ${z.poTerminie ? 'po-terminie' : ''}${odbiorGora ? ' odbior-u-gory' : ''}" data-rodzaj="zlecenie" data-id="${esc(z.id)}">
        <div class="opis">
          <div class="tytul"><button type="button" class="tytul-historii" data-akcja="historia" title="Historia: kto, kiedy, notatki i zdjęcia">${esc(z.tytul)}</button> <span class="tytul-numer"><span class="slaby">${esc(z.numer)}</span>${z.naZmiane ? ` <span class="znacznik neutral">${esc(z.naZmiane)}</span>` : ''}</span></div>
          ${/* R-4 (wybór właściciela 2026-12-07): na liście stan mówi sama plakietka (słowo i kolor) — pasek kroków powtarzał to samo
               w każdym wierszu. Pasek pokazuje się po „Więcej” (tu) i w oknie Historia (pokazHistorie). */
            wiecejOtwarte.has(z.id) ? krokiZlecenia(z.status, z.id) : ''}
          ${z.postep && z.otwarte ? `<div class="postep-zlecenia">${ik('odtworz', 14)}W toku: ${esc(z.postep.opis)} <span class="slaby">(ostatnio ${esc(z.postep.ostatni)})</span></div>` : ''}
          ${z.czynnosc && z.otwarte ? `<div class="slaby">${z.czynnosc === 'proba' ? ik('proba') + 'zaliczy się samo po próbie jakościowej' : ik('przeglady') + 'zaliczy się samo po przeglądzie UR'}</div>` : ''}
          <div class="szczegoly">
            <span class="znacznik rodzaj-zadania">${z.checklista ? rodzajNapis : esc(rodzajNapis)}</span>
            ${maszynyPasek}${z.okno ? ` <span class="znacznik neutral" title="Wcześniej nie da się go zrobić">${ik('klepsydra', 14)}${esc(z.okno)}</span>` : ''}
            <span class="znacznik ${klasaZlecenia(z.status)}">${esc(z.zaplanowane && z.zaplanowaneNa ? `Zaplanowane na ${z.zaplanowaneNa}` : z.etykieta)}</span>
            ${z.pilne ? '<span class="znacznik alarm">Pilne</span>' : ''}
            ${z.spoznienie ? `<span class="znacznik alarm">${ik('zegar', 14)}${esc(z.spoznienie)}</span>` : ''}
            ${z.niewykonane ? `<span class="znacznik alarm" title="Zmiana zamknięta z niewykonanymi pozycjami — nie przeszły na następną zmianę">Niewykonane: ${z.niewykonane}${z.checklista ? ` z ${z.checklista.wszystkie}` : ''}</span>` : ''}
            <span class="znacznik neutral">${esc(z.dzialNazwa)}</span>
            ${miejsceIWymagania(z)}
            ${z.doKierownika ? '<span class="znacznik uwaga" title="Kierownik działu je przekaże albo rozdzieli">Do rozdzielenia</span>' : ''}
            ${plakietkiCodziennie(z)}
            ${z.zatwierdzoneAuto ? '<span class="znacznik neutral" title="Zmiana się skończyła — serwer zatwierdził zadanie sam, bez odbioru kierownika">Zatwierdzone automatycznie</span>' : ''}
            ${z.odbiorZakonczony ? `<span class="znacznik neutral" title="Odbiór zadań zmianowych jest do końca zmiany + ${Hala.karencjaOdbioru(hala.kontrakt && hala.kontrakt.stale)} min">Tylko do wglądu</span>` : ''}
          </div>
          ${z.opis ? `<div class="slaby tekst-opisu">${esc(z.opis)}</div>` : ''}
          ${odbiorGora}${pozycje}
          ${/* D76: komu kierownik działu rozdzielił zlecenie i ile już zrobione (✓ zrobione, ▶ w robocie, ✗ nie może, ○ czeka). */
            z.rozdzial ? `<div class="postep-zlecenia">Rozdzielone: <b>${esc(z.rozdzial.tekst)}</b> — ${z.rozdzial.osoby.map(o =>
              `<span class="${o.znak === '✓' ? 'tekst-ok' : o.znak === '✗' ? 'tekst-alarm' : ''}">${znakIk(o.znak)} ${esc(o.kto)}</span>`).join(', ')}</div>` : ''}
          ${/* D76 (właściciel 2026-10-19): wgląd w postęp dla upoważnionych (W.rozdzialZlecenia → czesci) — każda część: stan,
               kiedy zrobiona, notatka, zdjęcia, powód „Nie mogę”. Zwinięte, rozwinięte przy „Do odbioru”. */
            z.rozdzial && z.rozdzial.czesci && z.rozdzial.czesci.length ? `<details class="pozycje-zlecenia czesci-zlecenia"${z.doZamkniecia ? ' open' : ''}><summary>Części — szczegóły</summary>
            <ul>${z.rozdzial.czesci.map(c => `<li class="stan-${c.znak === '✓' ? 'wykonana' : 'czeka'}"><span aria-hidden="true">${znakIk(c.znak)}</span> <b>${esc(c.kto)}</b> <span class="slaby">— ${esc(c.stan)}${c.kiedy ? ` ${esc(c.kiedy)}` : ''}</span>${c.powod ? ` <span class="tekst-alarm">— ${esc(c.powod)}</span>` : ''}${c.notatka ? `<div class="slaby">${ik('notatka', 14)}${esc(c.notatka)}</div>` : ''}${zdjecia(c.zdjecia, '', [z.tytul, c.kto, c.notatka].filter(Boolean).join(' · '))}</li>`).join('')}</ul></details>` : ''}
          ${/* Dowody zwykłego zlecenia (bez pozycji) — jak „Do odbioru”, tylko do odczytu: kto i kiedy zrobił i odebrał (notatka i zdjęcia niżej). */
            kier && z.prawoWgladu && !z.pozycje.length && z.wykonanoPrzez && !z.otwarte
              ? `<div class="slaby poz-dowody">Zrobione przez ${esc(z.wykonanoPrzez)}${z.wykonanoKiedy ? ` ${esc(z.wykonanoKiedy)}` : ''}${z.odebranoKiedy && z.status === 'zamkniete' ? ` · odebrane ${esc(z.odebranoKiedy)}` : ''}</div>` : ''}
          ${/* „Nie mogę (N)” — kto, kiedy i powód każdego odrzucenia (zwarte, rozwijane); tylko do odczytu dla odbierających, na zamkniętych/odebranych. */
            kier && z.prawoWgladu && !z.otwarte && z.odrzucenia && z.odrzucenia.length
              ? `<details class="slaby odrzucenia"><summary>Nie mogę (${z.odrzucenia.length})</summary><ul>${z.odrzucenia.map(o => `<li>${esc(o.kto)}${o.kiedy ? `, ${esc(o.kiedy)}` : ''}: ${esc(o.powod)}</li>`).join('')}</ul></details>` : ''}
          ${z.odpowiedz ? `<div class="odpowiedz">${esc(z.odpowiedz)}</div>` : ''}
          ${z.notatka ? `<div class="odpowiedz">${ik('notatka')}${esc(z.notatka)}</div>` : ''}
          ${z.uwagiZwrotu && (z.otwarte || (kier && z.prawoWgladu)) ? `<div class="slaby">Zwrócone${z.zwrotKiedy && !z.otwarte ? ` (${esc(z.zwrotKiedy)})` : ''}: ${esc(z.uwagiZwrotu)}</div>` : ''}
          ${zdjecia(z.zdjecia, 'Od działu:', [z.tytul, z.kto, z.notatka].filter(Boolean).join(' · '))}${zdjecia(z.zdjeciaKierownika, 'Do zadania:', z.tytul)}
        </div>
        ${z.zaplanowane ? `<div class="numer slaby">zleci się<br><b class="tekst-planu">${esc(z.zaplanowaneNa || '—')}</b><br>${esc(z.terminPlanu)}${z.zlecil ? `<br>${esc(z.zlecil)}` : ''}</div>`
          : `<div class="numer slaby">${esc(z.zleconoDzien)} ${esc(z.zlecono)}${z.zlecil ? `<br>${esc(z.zlecil)}` : ''}${z.termin ? `<br><span class="${z.poTerminie ? 'tekst-alarm' : ''}">termin ${esc(z.termin)}</span>` : ''}</div>`}
        <div class="akcje">${akcjeZlecenia(z, { zrob, kier, stale })}</div>
      </article>`;
  }

  /* Okno szczegółów pozycji checklisty przy odbiorze (Zlecenia → „Do odbioru” i Pulpit). Pokazuje to, co dział zostawił przy tej
     pozycji: zdjęcie (powiększa to samo okno co przy zwykłym zleceniu), notatkę, kto i kiedy ją zamknął. D87: z okna odbiera się
     JEDNĄ pozycję („Odbierz pozycję”), zwraca ją do poprawy z powodem („Zwróć pozycję” — wraca tylko ona) albo całą listę
     („Odbierz całą”, „Zwróć całą”). Wszystkie przyciski idą tą samą ścieżką co przyciski na wierszu (akcjaZlecenia): pasek
     „Cofnij”, pytanie o powód, uprawnienia. */
  const ZNAK_POZ = { wykonana: '✓', pominieta: '–', czeka: '○' };
  function rysujPozycje() {
    const z = pozOtwarta && zlecBufor.get(pozOtwarta.zlecenie);
    const p = z && z.pozycje.find(x => x.id === pozOtwarta.pozycja);
    if (!z || !p || !z.doZamkniecia) { if (okPoz.open) okPoz.close(); return; }
    const sz = p.szczegoly;
    const dzis = sz.data === W.dataKrotka(hala.teraz());
    const kiedy = sz.godz ? `${sz.godz}${sz.data && !dzis ? `, ${sz.data}` : ''}` : '';
    const kto = sz.kto ? esc(sz.kto) : sz.automat ? 'automatycznie (czynność w aplikacji)' : '';
    const ktoKiedy = p.niewykonana ? 'Niewykonana — zmiana została zamknięta bez tej pozycji.' : p.stan === 'czeka' ? 'Dział jeszcze jej nie zamknął.'
      : `${p.stan === 'pominieta' ? 'Pominięta' : 'Zrobiona'}${kto ? ` przez ${kto}` : ''}${kiedy ? `, ${esc(kiedy)}` : ''}${!kto && !kiedy ? ' — brak danych, kto i kiedy' : ''}`;
    const kier = mozeWyslac('zlecenie.zamkniete') && z.moznaOdebrac;
    const poz = kier && z.mozeOdbieracPozycje && mozeWyslac('zlecenie.pozycja_odebrana');
    $('t-okno-pozycji-zlecenia').textContent = p.nazwa || 'Pozycja';
    $('pozycja-zlecenia-tresc').innerHTML = `
      <p class="slaby">Zadanie: ${esc(z.tytul)} · ${esc(z.numer)} · pozycja ${z.pozycje.indexOf(p) + 1} z ${z.pozycje.length}</p>
      <p class="pozycja-kto"><span aria-hidden="true">${znakIk(ZNAK_POZ[p.stan])}</span> ${ktoKiedy}</p>
      ${p.odebrana ? `<p class="pozycja-kto tekst-ok">Odebrana${p.odebranaPrzez ? ` przez ${esc(p.odebranaPrzez)}` : ''}${p.odebranaGodz ? `, ${esc(p.odebranaGodz)}` : ''}</p>` : ''}
      ${p.opis ? `<p class="slaby opis-pozycji">${esc(p.opis)}</p>` : ''}
      ${p.stan === 'pominieta' ? `<div class="pozycja-pole"><b>Powód pominięcia</b><p>${p.powod ? esc(p.powod) : '<span class="slaby">Bez powodu</span>'}</p></div>` : ''}
      <div class="pozycja-pole"><b>${ik('aparat')} Zdjęcie wykonania</b>${sz.zdjecia.length
        ? zdjeciaWiersza(sz.zdjecia, '', [p.nazwa, z.tytul, sz.kto].filter(Boolean).join(' · ')) : '<p class="slaby">Brak zdjęcia</p>'}</div>
      <div class="pozycja-pole"><b>${ik('notatka')} Opis od wykonawcy</b>${sz.notatka ? `<p class="pozycja-notatka">${esc(sz.notatka)}</p>` : '<p class="slaby">Bez opisu</p>'}</div>
      <p class="slaby pozycja-uwaga">${poz ? 'Odbierasz pozycję po pozycji albo całą listę naraz. Zwrot pozycji wraca do działu tylko ją — reszta zostaje odebrana.'
        : 'Odbiór i zwrot dotyczą całego zadania.'}</p>`;
    const b = (akcja, napis, klasa) => `<button type="button"${klasa ? ` class="${klasa}"` : ''} data-pozycja-akcja="${akcja}">${napis}</button>`;
    const cala = z.status === 'wykonane' && z.mozeOdbieracPozycje;
    $('pozycja-zlecenia-akcje').innerHTML = !kier ? ''
      : poz ? (p.stan !== 'czeka' && !p.odebrana ? (z.zwrotDozwolony === false ? '' : b('poz-zwroc', 'Zwróć pozycję')) + b('poz-odbierz', 'Odbierz pozycję', 'glowny') : '')
          + (z.zwrotDozwolony === false ? '' : b('zwroc', 'Zwróć całą')) + b('zamknij', z.odbior && z.odbior.odebrane > 0 ? 'Odbierz resztę' : 'Odbierz całą', p.odebrana || p.stan === 'czeka' ? 'glowny' : '')
      : (z.zwrotDozwolony === false ? '' : b('zwroc', cala ? 'Zwróć całą' : 'Zwróć zadanie')) + b('zamknij', z.status === 'wykonane' ? 'Odbierz zadanie' : 'Zamknij zadanie', 'glowny');
    for (const e of $('pozycja-zlecenia-tresc').querySelectorAll('img[data-plik]'))
      zaladujZdjecie(e);
  }
  Panel.pokazPozycje = (zlecenie, pozycja) => {
    pozOtwarta = { zlecenie, pozycja };
    rysujPozycje();
    if (pozOtwarta && zlecBufor.get(zlecenie) && !okPoz.open) okPoz.showModal();
  };
  okPoz.addEventListener('click', ev => {
    const foto = ev.target.closest('[data-zdjecie]');
    if (foto) { pokazZdjecie(foto.dataset.zdjecie, foto.dataset.podpis); return; }
    const b = ev.target.closest('[data-pozycja-akcja]');
    if (!b || !pozOtwarta) return;
    // Ta sama ścieżka co przyciski wiersza (akcjaZlecenia: cofnięcie odbioru, pytanie o powód zwrotu, uprawnienia) — okno tylko je skraca.
    const { zlecenie, pozycja } = pozOtwarta;
    const napis = b.textContent.trim();
    okPoz.close();
    akcjaZlecenia({ dataset: { akcja: b.dataset.pozycjaAkcja, pozycja }, textContent: napis }, zlecenie);
  });
  okPoz.addEventListener('close', () => { if (!okPoz.open) pozOtwarta = null; });   // close przychodzi asynchronicznie — nie kasuj, gdy okno otwarto już na nowo

  /* Zdjęcie od działu w dużym rozmiarze — kierownik ocenia wykonanie, a miniatura 64 px nic nie mówi. */
  Panel.pokazZdjecie = (id, podpis) => pokazZdjecie(id, podpis);
  async function pokazZdjecie(id, podpis) {
    $('zdjecie-duze').src = await hala.adresPliku(id);
    $('zdjecie-opis').textContent = podpis || '';
    $('okno-zdjecia').showModal();
  }

  /* Pytanie o tekst (powód zwrotu, odwołania) w oknie aplikacji. null = Anuluj. */
  /* wstecz — napis przycisku „zostaw jak jest” (domyślnie „Anuluj”). Przy pytaniu „Odwołać zlecenie?” samo „Anuluj” stało obok
     „Odwołaj zlecenie” i nie było wiadomo, który kończy, a który wycofuje — tam „Nie”. */
  Panel.zapytajTekst = ({ tytul, etykieta, wymagany, przycisk, wstecz }) => new Promise(ok => {
    const o = $('okno-tekstu'), f = $('formularz-tekstu');
    let wynik = null;
    $('t-okno-tekstu').textContent = tytul;
    $('tekst-etykieta').textContent = etykieta;
    $('tekst-tak').textContent = przycisk || 'OK';
    o.querySelector('[data-zamknij]').textContent = wstecz || 'Anuluj';
    f.tekst.value = '';
    f.querySelector('.blad').hidden = true;
    f.onsubmit = ev => {
      ev.preventDefault();
      const t = f.tekst.value.trim();
      if (wymagany && !t) { const b = f.querySelector('.blad'); b.textContent = 'Napisz to — dział zobaczy ten tekst.'; b.hidden = false; return; }
      wynik = t; o.close();
    };
    o.addEventListener('close', () => ok(wynik), { once: true });
    o.showModal();
    f.tekst.focus();
  });

  // Zdjęcie ze zgłoszenia awarii (D47) — dotknięcie miniatury powiększa, jak w zleceniach.
  $('lista-awarii').addEventListener('click', async ev => {
    const foto = ev.target.closest('[data-zdjecie]');
    if (foto) { pokazZdjecie(foto.dataset.zdjecie, foto.dataset.podpis); return; }
    // R7 (2026-11-09): kierownik zakładu odwołuje awarię (fałszywy alarm). Powód jest obowiązkowy (kontrakt: ≤ 1000 znaków).
    const b = ev.target.closest('[data-akcja="anuluj-awarie"]');
    if (!b) return;
    try {
      const powod = await Panel.zapytajTekst({ tytul: 'Odwołać awarię?', etykieta: 'Dlaczego? (np. fałszywy alarm, zgłoszenie podwójne)',
                                               wymagany: true, przycisk: 'Odwołaj awarię', wstecz: 'Nie' });
      if (powod === null) return;
      if (powod.length > 1000) { komunikat(`Powód za długi: ${powod.length} znaków, najwyżej 1000. Skróć opis.`, 'blad'); return; }
      await hala.zapisz('awaria.anulowana', b.dataset.id, { powod });
      komunikat('Awaria odwołana', 'ok');
    } catch (e) { komunikat(komunikatBledu(e), 'blad'); }
  });
  /* D87: te same wiersze zleceń stoją na liście Zleceń i w kartach obchodów na Pulpicie („Do odbioru”) — jeden obsługiwacz kliknięć. */
  async function obsluzKlikZlecenia(ev) {
    const foto = ev.target.closest('[data-zdjecie]');
    if (foto) { pokazZdjecie(foto.dataset.zdjecie, foto.dataset.podpis); return; }
    const b = ev.target.closest('[data-akcja]');
    if (!b) return;
    const wiersz = b.closest('[data-id]');
    if (!wiersz) return;
    const id = wiersz.dataset.id;
    if (b.dataset.akcja === 'pozycja') { Panel.pokazPozycje(id, b.dataset.pozycja); return; }
    // D60: zgłoszenie, narzędzia, BHP — ta sama lista, ich przyciski obsługuje zgloszenia.js.
    if (wiersz.dataset.rodzaj && wiersz.dataset.rodzaj !== 'zlecenie') { await Panel.widoki.zgloszenia.akcja(wiersz.dataset.rodzaj, b.dataset.akcja, id, b); return; }
    await akcjaZlecenia(b, id);
  }
  $('lista-zlecen').addEventListener('click', obsluzKlikZlecenia);
  $('lista-zlecen-zmiany').addEventListener('click', obsluzKlikZlecenia);
  $('lista-czeka').addEventListener('click', obsluzKlikZlecenia);          // „Czeka na Ciebie” — te same przyciski co w Zleceniach
  $('lista-zlecen-zmiany').addEventListener('click', ev => {         // pamięć rozwinięć sekcji w wierszach (jak na liście Zleceń)
    const sum = ev.target.closest('summary');
    const det = sum && sum.parentElement;
    if (!det || det.tagName !== 'DETAILS' || det.classList.contains('zlecenia-zakonczone')) return;
    const k = kluczRozwiniecia(det);
    if (k) rozwiniecia.set(k, !det.open);
  });

  /* Odbiór jednej pozycji checklisty (D87). Po ostatniej odebranej zlecenie zamyka się samo — z paskiem „Cofnij”, jak „Odbierz całą”;
     hub ma siatkę bezpieczeństwa (porzadkuj_odebrane) na wypadek, gdyby to zamknięcie się nie wysłało. */
  async function odbierzPozycje(id, pozycja) {
    await hala.zapisz('zlecenie.pozycja_odebrana', id, { pozycja });
    // Toast sukcesu tylko, gdy stan (ta sama reguła co w hubie) naprawdę przyjął odbiór — inaczej widać tylko komunikat o odrzuceniu zapisu.
    const po = hala.obiekt('zlecenie', id);
    if (!((Hala.odbiorPozycji((po && po.dane) || {}).pozycje[pozycja] || {}).odebrana)) return;
    if (W.czyZamknacPoOdbiorze(hala.obiekt('zlecenie', id))) {
      const { pasek } = await window.HalaDzialania.zapiszZCofnieciem(hala, 'zlecenie.zamkniete', id, {},
        { tekst: 'Odebrane wszystkie pozycje.', komunikat, cofnieto: t => komunikat(t, 'ok') });
      if (!pasek) komunikat('Odebrane wszystkie pozycje', 'ok');
    } else {
      const z = hala.obiekt('zlecenie', id), o = Hala.odbiorPozycji((z && z.dane) || {});
      komunikat(`Pozycja odebrana (${o.odebrane}/${o.wszystkie})`, 'ok');
    }
  }
  /* Zwrot jednej pozycji (D87): powód obowiązkowy, wraca do działu tylko ta pozycja, pozostałe zostają odebrane. */
  async function zwrocPozycje(id, pozycja) {
    const z = hala.obiekt('zlecenie', id);
    const p = ((z && z.dane && z.dane.pozycje) || []).find(x => x.id === pozycja);
    // Checklista jeszcze nie oddana (nowe/przyjęte): zlecenie zostaje u osoby, wraca tylko pozycja — nie „do działu”.
    const otwarta = !!z && z.status !== 'wykonane';
    const uwagi = await Panel.zapytajTekst({ tytul: otwarta ? 'Zwrócić pozycję do poprawy?' : 'Zwrócić pozycję do działu?',
                                             etykieta: `„${(p && p.nazwa) || 'Pozycja'}” — co trzeba poprawić? Wróci tylko ta pozycja${otwarta ? ', zadanie zostaje u osoby' : ''}.`,
                                             wymagany: true, przycisk: 'Zwróć pozycję' });
    if (!uwagi) return;
    if (uwagi.length > 2000) { komunikat(`Powód za długi: ${uwagi.length} znaków, najwyżej 2000. Skróć opis.`, 'blad'); return; }
    await hala.zapisz('zlecenie.pozycja_zwrocona', id, { pozycja, uwagi });
    const po = hala.obiekt('zlecenie', id);
    if (!((Hala.odbiorPozycji((po && po.dane) || {}).pozycje[pozycja] || {}).zwrocona)) return;       // odrzucone przez regułę — bez toastu sukcesu
    komunikat(otwarta ? 'Pozycja wraca do poprawy — zadanie zostaje u osoby' : 'Pozycja wróciła do działu — pozostałe zostają odebrane', 'ok');
  }

  async function akcjaZlecenia(b, id) {
    try {
      if (b.dataset.akcja === 'poz-odbierz') { await odbierzPozycje(id, b.dataset.pozycja); return; }
      if (b.dataset.akcja === 'poz-zwroc') { await zwrocPozycje(id, b.dataset.pozycja); return; }
      if (b.dataset.akcja === 'wiecej') { if (wiecejOtwarte.has(id)) wiecejOtwarte.delete(id); else wiecejOtwarte.add(id); narysuj(); return; }
      wiecejOtwarte.delete(id);
      if (b.dataset.akcja === 'wykonaj') { Panel.widoki.zgloszenia.wykonaj(id); return; }
      if (b.dataset.akcja === 'historia') { pokazHistorie(id); return; }
      if ((b.dataset.akcja === 'przekaz' || b.dataset.akcja === 'rozdziel') && window.HalaDzialania) {
        window.HalaDzialania[b.dataset.akcja](hala, id, { gotowe: t => komunikat(t, 'ok') });
        return;
      }
      if (b.dataset.akcja === 'zamknij') {
        // Etap 6c: bez pytania — pasek „Odebrane. Cofnij” (kilka sekund); starszy serwer bez cofania dostaje zwykły komunikat.
        const { pasek } = await window.HalaDzialania.zapiszZCofnieciem(hala, 'zlecenie.zamkniete', id, {}, { komunikat, cofnieto: t => komunikat(t, 'ok') });
        if (!pasek) komunikat('Odebrane', 'ok');
      }
      if (b.dataset.akcja === 'anuluj') {
        const powod = await Panel.zapytajTekst({ tytul: 'Odwołać zadanie?', etykieta: 'Dlaczego? (można zostawić puste)', przycisk: 'Odwołaj zadanie', wstecz: 'Nie' });
        if (powod === null) return;
        const { pasek } = await window.HalaDzialania.zapiszZCofnieciem(hala, 'zlecenie.anulowane', id, powod ? { powod } : {},
          { tekst: 'Zadanie odwołane.', komunikat, cofnieto: t => komunikat(t, 'ok') });
        if (!pasek) komunikat('Zadanie odwołane', 'ok');
      }
      if (b.dataset.akcja === 'postep-dzis') {
        const uwagi = await Panel.zapytajTekst({ tytul: 'Dodaj postęp', etykieta: 'Co zrobione (widać w historii zadania)', wymagany: true, przycisk: 'Zapisz postęp' });
        if (!uwagi) return;
        await hala.zapisz('zlecenie.postep', id, { uwagi });
        komunikat('Postęp zapisany', 'ok');
      }
      if (b.dataset.akcja === 'zmien-plan') Panel.noweZlecenie(null, hala.obiekt('zlecenie', id));
      if (b.dataset.akcja === 'edytuj') Panel.widoki.stale.otworzInstancje(hala.obiekt('zlecenie', id));
      if (b.dataset.akcja === 'zlec-teraz') {
        // D47: zaplanowane zlecenie od razu — jak hub o planowanej chwili (termin „po starcie” liczony od teraz).
        const z = hala.obiekt('zlecenie', id);
        const termin = W.terminAktywacji((z && z.dane) || {}, hala.teraz());
        await hala.zapisz('zlecenie.aktywowane', id, termin ? { termin } : {});
        komunikat('Zlecone — dział dostał powiadomienie', 'ok');
      }
      if (b.dataset.akcja === 'zwroc') {
        const cala = /całą/.test(b.textContent);
        const uwagi = await Panel.zapytajTekst({ tytul: cala ? 'Zwrócić całą listę do działu?' : 'Zwrócić do działu?', etykieta: 'Co poprawić?', wymagany: true, przycisk: cala ? 'Zwróć całą' : 'Zwróć' });
        if (!uwagi) return;
        await hala.zapisz('zlecenie.zwrocone', id, { uwagi });
        komunikat('Zwrócone do działu', 'ok');
      }
      if (b.dataset.akcja === 'jako-stale' && Panel.widoki.stale) Panel.widoki.stale.zZlecenia(hala.obiekt('zlecenie', id));
    } catch (e) { komunikat(komunikatBledu(e), 'blad'); }
  }

  // ------------------------------------------------------------ okna: nowe zlecenie i zgłoszenie awarii

  const opcje = (lista, pusta) => (pusta !== undefined ? `<option value="">${esc(pusta)}</option>` : '')
    + lista.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('');
  const linieLista = () => Object.entries(hala.slowniki.linie || {})
    .sort(([, a], [, b]) => ((a || {}).kolejnosc || 999) - ((b || {}).kolejnosc || 999))
    .map(([k, v]) => [k, (v && v.nazwa) || k]);
  const maszynyLinii = linia => Object.entries(hala.slowniki.maszyny || {}).filter(([, m]) => W.maszynaPasujeDoLinii(m, linia))
    .map(([k, m]) => [k, `${(m && m.nazwa) || k} (${k})`])
    .sort(([, a], [, b]) => a.localeCompare(b, 'pl', { numeric: true }));
  /* 2026-10-12: w zakładzie z jedną linią (właściciel wyznacza tylko maszyny) pola linii w oknach są zbędne — chowamy
     je (klasa pole-linii); wartość zostaje w ukrytym polu, więc zapis zmienionego zlecenia czy osoby jej nie gubi. */
  /* Skan QR maszyny (2026-10-13) da się wymagać tylko z wybraną maszyną — bez niej pole jest wyłączone i odznaczone. */
  const pokazSkan = f => {
    const jest = !!f.maszyna.value;
    f.wymagaj_skanu.disabled = !jest;
    if (!jest) f.wymagaj_skanu.checked = false;
    f.querySelector('[data-bez-maszyny]').hidden = jest;
  };
  Panel.pokazSkan = pokazSkan;
  const pokazPolaLinii = korzen => {
    const wiele = W.wieleLinii(hala.slowniki);
    for (const el of korzen.querySelectorAll('.pole-linii')) el.hidden = !wiele;
    return wiele;
  };

  function otworzOkno(okno) {
    const f = okno.querySelector('form');
    f.querySelector('.blad').hidden = true;
    okno.showModal();
    [...f.querySelectorAll('input, select, textarea')].find(e => !e.closest('[hidden]'))?.focus();
  }
  for (const okno of document.querySelectorAll('dialog.okno')) {
    okno.querySelector('[data-zamknij]').addEventListener('click', () => okno.close());
    // showModal() daje fokus pierwszemu elementowi, który go przyjmie. W długim oknie, gdzie jedyny taki element to „Zamknij”
    // na samym dole (Role i uprawnienia, Kody QR, dzień w kalendarzu), okno otwierało się przewinięte do końca.
    okno.showModal = function () { HTMLDialogElement.prototype.showModal.call(this); this.scrollTop = 0; };
  }

  /* Pole datetime-local podaje czas ZAKŁADU (Europe/Warsaw), a nie strefę monitora — hub trzyma UTC. */
  function lokalnyNaIso(tekst) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(tekst || '');
    return m ? new Date(Hala.zLokalnego(+m[1], +m[2], +m[3], +m[4], +m[5])).toISOString() : null;
  }

  // Nowe zlecenie: dział → podpowiedź osób z ról tego działu; linia → maszyny tej linii.
  const fz = $('formularz-zlecenia');
  function osobyDzialu(kod) {
    // 1.44.0: W.osobyDoZlecenia — Prezes w dziale Kierownika zakładu widzi też Menedżerów; reszta jak dotąd (osoby z rolą działu).
    return W.osobyDoZlecenia(kod, hala.pracownicy || [], hala.kontrakt.stale || {}, roleJa());
  }
  /* „Nowe zlecenie” — puste albo wypełnione zleceniem stałym („Zleć teraz”, D31). Wymagania domyślnie zaznaczone:
     egzekwowanie ma być zasadą, a kierownik odznacza je świadomie. D47: zlecenie zaplanowane wcześniej (zanim UI etap 2
     zabrał „Zaplanuj na” z tego okna — dziś powtarzalne zadania na później to Zlecenia stałe) zmienia się tym samym oknem
     (edycja = obiekt zlecenia; dział, linia i maszyna wtedy bez zmian). */
  function pokazPlan() {
    const plan = !!fz.edycja.value;
    // 2026-10-27 („widok przyszłych zleceń zleconych na kolejne dni”): nowe zlecenie też można zaplanować na wybrany dzień
    // (kierownik zakładu) — dział zobaczy je dopiero wtedy, a kalendarz Zleceń pokazuje je wcześniej.
    const naPozniej = plan || mozeWyslac('zlecenie.zaplanowane');
    $('zlecenie-plan').hidden = !naPozniej;
    $('zlecenie-plan').querySelector('legend').textContent = plan ? 'Zaplanuj na' : 'Zleć dopiero później (opcjonalnie)';
    $('zlecenie-termin').hidden = plan;
    $('zlecenie-od').hidden = plan;
    $('zlecenie-termin-po').hidden = !(naPozniej && (plan || fz.plan_dzien.value));
    const w = W.planZFormularza({ dzien: fz.plan_dzien.value, godzina: fz.plan_godzina.value, zmiany: hala.slowniki.zmiany, teraz: hala.teraz() });
    $('zlecenie-plan-opis').textContent = !naPozniej ? '' : !fz.plan_dzien.value ? (plan ? 'Wybierz dzień startu.' : 'Puste = zadanie idzie do działu od razu.')
      : w.blad ? w.blad : `Dział zobaczy je ${w.opis} i wtedy dostanie powiadomienie.`;
    fz.querySelector('button[type="submit"]').textContent = plan ? 'Zapisz' : fz.plan_dzien.value ? 'Zaplanuj' : 'Zleć';
  }
  /* D55: „Dla kogo” — osoby działu do zaznaczenia (każda dostaje własne zlecenie); „Na zmianę” — zmiany ze słownika. */
  /* D56: maszyny zlecenia jako lista do zaznaczenia (kilka naraz); ukryte pole „maszyna” = pierwsza zaznaczona (skan, plan). */
  /* Czytelność 2 — zlecenie/kalendarz (właściciel 2026-12-09, pkt 1): jedna lista maszyn do zaznaczenia dla „Nowe zlecenie”
     i okna zapisanego (stale.js) — grupy z W.maszynyWgLinii; nagłówek linii tylko, gdy grup jest więcej niż jedna. */
  Panel.maszynyDoZaznaczenia = (linia, nazwa, zaznaczone, klasa) => {
    const grupy = W.maszynyWgLinii(hala.slowniki, linia, zaznaczone);
    const wyb = new Set((zaznaczone || []).map(String));
    const pola = g => `<div class="${klasa}">${g.maszyny.map(([k, n]) =>
      `<label class="zaznacz"><input type="checkbox" name="${nazwa}" value="${esc(k)}" ${wyb.has(k) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div>`;
    if (!grupy.length) return `<span class="slaby">${linia && linia !== W.LINIA_KAZDA ? 'Na tej linii nie ma maszyn — wybierz inną albo „— każda —”.'
      : Panel.sciezka('Brak maszyn — dodaj je w Ustawieniach → Maszyny i urządzenia.')}</span>`;
    if (grupy.length === 1 && grupy[0].linia !== null) return pola(grupy[0]);
    return grupy.map(g => `<div class="maszyny-grupa" role="group" aria-label="${esc(g.nazwa)}"><p class="maszyny-grupa-nazwa">${esc(g.nazwa)}</p>${pola(g)}</div>`).join('');
  };
  function rysujMaszynyZlecenia(zaznaczone) {
    const el = document.querySelector('#zlecenie-maszyny [data-maszyny]');
    el.innerHTML = Panel.maszynyDoZaznaczenia(fz.linia.value, 'maszyny', zaznaczone, 'zaznaczenia');
    synchMaszyny();
  }
  function synchMaszyny() {
    const pierwsza = (fz.querySelector('input[name="maszyny"]:checked') || {}).value || '';
    if (![...fz.maszyna.options].some(o => o.value === pierwsza)) fz.maszyna.insertAdjacentHTML('beforeend', `<option value="${esc(pierwsza)}"></option>`);
    fz.maszyna.value = pierwsza;
    pokazSkan(fz);
  }
  /* D76: działy, którym zalogowana osoba zleca (lider UR i kierownik KJ — tylko swój), i „Też dla działów” (kilka naraz). */
  const roleJa = () => (hala.pracownik && hala.pracownik.role) || [];
  const dzialyZlecajacego = () => W.dzialyDoZlecania(hala.kontrakt.stale || {}, roleJa());
  Panel.dzialyZlecajacego = dzialyZlecajacego;
  /* Czytelność 2 (pkt 1): „Też dla działów” rozwija przycisk „+ inny dział” pod „Dział” — lista działów jest schowana, dopóki ktoś
     jej nie otworzy albo coś w niej nie jest zaznaczone. Drugi klik zwija (gdy nic nie zaznaczone). */
  let tezOtwarte = false;
  function rysujTezDzialy(zaznaczone) {
    const inne = dzialyZlecajacego().filter(d => d.kod !== fz.dzial.value && d.kod !== 'kierownik');
    const mozna = !!inne.length && !fz.edycja.value;
    const zazn = (zaznaczone || []).filter(k => inne.some(d => d.kod === k));
    if (zazn.length) tezOtwarte = true;
    $('zlecenie-tez-dodaj').hidden = !mozna;
    $('zlecenie-tez-dodaj').setAttribute('aria-expanded', String(mozna && tezOtwarte));
    $('zlecenie-tez').hidden = !mozna || !tezOtwarte;
    $('zlecenie-tez').querySelector('[data-tez]').innerHTML = inne.map(d => `<label class="zaznacz"><input type="checkbox" name="tez_dzialy" value="${esc(d.kod)}" ${zazn.includes(d.kod) ? 'checked' : ''}> ${esc(d.nazwa)}</label>`).join('');
  }
  $('zlecenie-tez-dodaj').addEventListener('click', () => {
    const zazn = [...fz.querySelectorAll('input[name="tez_dzialy"]:checked')].map(x => x.value);
    if (tezOtwarte && zazn.length) { fz.querySelector('input[name="tez_dzialy"]:checked').focus(); return; }
    tezOtwarte = !tezOtwarte;
    rysujTezDzialy(zazn);
    if (tezOtwarte) (fz.querySelector('input[name="tez_dzialy"]') || {}).focus?.();
  });
  function rysujOsobyZlecenia(zaznaczone) {
    // Napis „Dla kogo” krótki; objaśnienie (kto rozdzieli, osobne zlecenia) w rozwiniętej liście, podsumowanie w jednej linii.
    const stale = hala.kontrakt.stale || {}, dzial = fz.dzial.value;
    const opis = document.querySelector('#zlecenie-osoby [data-osoby-opis]');
    if (opis) opis.textContent = W.objasnienieDlaKogo(dzial, stale, roleJa());
    const el = document.querySelector('#zlecenie-osoby [data-osoby]');
    const odswiez = () => { const n = document.querySelectorAll('#zlecenie-osoby [name=osoby]:checked').length;
      const sum = document.querySelector('#zlecenie-osoby [data-osoby-podsumowanie]');
      if (sum) sum.textContent = W.podsumowanieDlaKogo(fz.dzial.value, hala.kontrakt.stale || {}, roleJa(), n); };
    const osoby = osobyDzialu(fz.dzial.value);
    el.innerHTML = osoby.map(([id, n]) => `<label class="zaznacz"><input type="checkbox" name="osoby" value="${esc(id)}" ${(zaznaczone || []).includes(id) ? 'checked' : ''}> ${esc(n)}${
      Hala.naUrlopie && Hala.naUrlopie(hala.slowniki, id, W.dzienZakladu(hala.teraz())) ? ' <span class="slaby">(urlop)</span>' : ''}</label>`).join('')
      || '<span class="slaby">Nikt w tym dziale nie ma konta.</span>';
    if (!el.dataset.podsumowanie) { el.dataset.podsumowanie = '1'; el.addEventListener('change', odswiez); }
    odswiez();
  }
  function rysujZmianyZlecenia(wybrana) {
    const zm = hala.slowniki.zmiany || {};
    fz.na_zmiane.innerHTML = '<option value="">teraz</option>' + Object.keys(zm).map(nr => {
      const z = W.naZmiane(nr, hala.slowniki, hala.teraz(), fz.dzial.value);
      // Późniejszą zmianę planuje tylko kierownik zakładu (D47) — liderzy UR i kierownicy KJ widzą tylko trwającą.
      return z && (z.biezaca || mozeWyslac('zlecenie.zaplanowane')) ? `<option value="${esc(nr)}">${esc(z.opis)}</option>` : '';
    }).join('');
    fz.na_zmiane.value = wybrana || '';
    opisZmianyZlecenia();
  }
  function opisZmianyZlecenia() {
    const z = fz.na_zmiane.value ? W.naZmiane(fz.na_zmiane.value, hala.slowniki, hala.teraz(), fz.dzial.value) : null;
    const p = $('zlecenie-zmiana-opis');
    p.hidden = !z;
    if (z) p.textContent = z.biezaca ? `Zadanie od razu, termin — koniec zmiany (${W.godzina(z.koniec)}), chyba że wpiszesz inny.`
      : `Dział zobaczy je o ${W.godzina(z.start)} (start zmiany) i dostanie powiadomienie; termin — koniec zmiany, chyba że wpiszesz inny.`;
  }
  let poZapisieZlecenia = null, wstepneZgloszenie = null;
  Panel.noweZlecenie = (wstepne, edycja, poZapisie) => {
    poZapisieZlecenia = poZapisie || null;
    wstepneZgloszenie = (!edycja && wstepne && wstepne.zgloszenie) || null;
    const w = edycja ? Object.assign({}, edycja.dane, { pilne: (edycja.dane || {}).priorytet === 'pilne' }) : (wstepne || {});
    fz.reset();
    // D76: lider UR i kierownik KJ zlecają tylko swojemu działowi; zmiana zaplanowanego pokazuje dział zlecenia (pole i tak zablokowane).
    const dzialyOkna = edycja ? ((hala.kontrakt.stale || {}).dzialy || []) : dzialyZlecajacego();
    fz.dzial.innerHTML = opcje(dzialyOkna.map(d => [d.kod, d.nazwa]));
    if (w.dzial) fz.dzial.value = w.dzial;
    pokazPolaLinii(fz);
    fz.linia.innerHTML = opcje(linieLista(), '— każda —');
    fz.linia.value = w.linia || '';
    fz.maszyna.innerHTML = opcje(maszynyLinii(fz.linia.value), '— żadna —');
    fz.maszyna.value = w.maszyna || '';
    fz.wykonawca.innerHTML = opcje(osobyDzialu(fz.dzial.value), '— cały dział —');
    fz.wykonawca.value = w.wykonawca || '';
    fz.edycja.value = edycja ? edycja.id : '';
    rysujOsobyZlecenia(w.wykonawca ? [w.wykonawca] : []);
    tezOtwarte = false;                                    // czytelność 2: „+ inny dział” zwinięte w każdym nowym oknie
    rysujTezDzialy([]);
    rysujMaszynyZlecenia(Array.isArray(w.maszyny) && w.maszyny.length ? w.maszyny : (w.maszyna ? [w.maszyna] : []));
    fz.czynnosc.value = w.czynnosc || '';
    $('zlecenie-czynnosc').hidden = !w.czynnosc;          // D72: typ czynności tylko, gdy przyszedł z zapisanego
    Panel.podpowiedziCzynnosci();
    $('zlecenie-maszyny').hidden = !!edycja;
    rysujZmianyZlecenia(edycja ? '' : (w.zmiana || ''));
    $('zlecenie-kto').hidden = !edycja;
    $('zlecenie-osoby').hidden = !!edycja;
    $('zlecenie-zmiana').hidden = !!edycja;
    fz.tytul.value = w.tytul || '';
    fz.opis.value = w.opis || '';
    fz.pilne.checked = !!w.pilne;
    if (wstepne) { fz.wymagaj_zdjecia.checked = !!w.wymagaj_zdjecia; fz.wymagaj_notatki.checked = !!w.wymagaj_notatki; fz.wymagaj_skanu.checked = !!w.wymagaj_skanu; }
    fz.termin.value = w.termin ? W.poleCzasu(w.termin) : '';
    fz.od.value = w.od ? W.poleCzasu(w.od) : '';
    fz.stale.value = edycja ? '' : (w.stale || '');
    fz.edycja.value = edycja ? edycja.id : '';
    if (edycja) { fz.wymagaj_zdjecia.checked = !!w.wymagaj_zdjecia; fz.wymagaj_notatki.checked = !!w.wymagaj_notatki; fz.wymagaj_skanu.checked = !!w.wymagaj_skanu; }
    fz.przypominaj_codziennie.checked = w.przypominaj_codziennie === true;
    fz.codzienny_postep.checked = w.codzienny_postep === true;
    codzienneWOknie = !edycja;
    pokazOpcjeCodzienne();
    pokazSkan(fz);
    // „Zapisz też na później” — tylko przy całkiem nowym zleceniu (nie z zapisanego, nie przy zmianie planu) i z prawem zapisu.
    $('zlecenie-zapisz-tez').hidden = !!edycja || !!w.stale || !mozeZapisacStale();
    // „Więcej opcji” rozwinięte, gdy coś w środku jest już wypełnione (W.wiecejOpcjiZlecenia) — inaczej zwinięte.
    $('zlecenie-wiecej').open = W.wiecejOpcjiZlecenia(wstepne, !!edycja);
    const start = edycja ? Date.parse(w.zaplanowane_na) : NaN;
    fz.plan_dzien.value = isNaN(start) ? '' : W.poleCzasu(start).slice(0, 10);
    fz.plan_godzina.value = isNaN(start) ? '' : W.poleCzasu(start).slice(11, 16);
    let po = w.termin_po_min;
    if (edycja && !(typeof po === 'number' && po >= 1) && w.termin && !isNaN(start)) {
      // Termin „na sztywno” z planu → ten sam termin jako „po starcie”: przesunięcie dnia startu przesunie i termin.
      const r = Math.round((Date.parse(w.termin) - start) / 60000);
      if (r >= 1) po = r;
    }
    const wDniach = typeof po === 'number' && po >= 1440 && po % 1440 === 0;
    fz.termin_po.value = typeof po === 'number' && po >= 1 ? String(wDniach ? po / 1440 : Math.round(po / 6) / 10) : '';
    fz.termin_po_jedn.value = wDniach ? 'dni' : 'godz';
    for (const pole of ['dzial', 'linia', 'maszyna']) fz[pole].disabled = !!edycja;
    $('zlecenie-zdjecie').hidden = !!edycja;
    $('zlecenie-ze-stalego').hidden = !w.stale || !!edycja;
    $('zlecenie-ze-stalego').textContent = w.stale ? 'Z zapisanego zadania — termin dla bieżącej zmiany, możesz go zmienić. Zlecisz je tak ile razy trzeba.' : '';
    $('t-okno-zlecenia').textContent = edycja ? 'Zmień zaplanowane zadanie' : w.stale ? 'Zleć teraz' : 'Nowe zadanie';
    pokazPlan();
    otworzOkno($('okno-zlecenia'));
  };
  /* 1.47.0: „Przypominaj codziennie do terminu” i „Codzienna notatka z postępu” — tylko przy nowym zadaniu z wpisanym terminem
     (zmiana zaplanowanego ich nie ma; trwające zmienia się w „Zmień” — stale.js). Bez terminu pola znikają i nie idą do huba. */
  let codzienneWOknie = true;
  function pokazOpcjeCodzienne() {
    const widac = codzienneWOknie && !!fz.termin.value;
    $('zlecenie-codziennie').hidden = $('zlecenie-codziennie-opis').hidden = !widac;
  }
  fz.termin.addEventListener('input', pokazOpcjeCodzienne);
  fz.termin.addEventListener('change', pokazOpcjeCodzienne);
  fz.plan_dzien.addEventListener('input', pokazPlan);
  fz.plan_godzina.addEventListener('input', pokazPlan);
  Panel.opcje = opcje;
  Panel.linieLista = linieLista;
  Panel.maszynyLinii = maszynyLinii;
  Panel.pokazPolaLinii = pokazPolaLinii;
  Panel.osobyDzialu = osobyDzialu;
  /* D72: jedna lista podpowiedzi „Co zrobić” (gotowe czynności + zapisane) dla wszystkich okien zleceń. */
  Panel.podpowiedziCzynnosci = () => {
    $('podpowiedzi-czynnosci').innerHTML = W.podpowiedziCzynnosci(hala.slowniki)
      .map(c => `<option value="${esc(c.nazwa)}">${esc([c.zdjecie ? 'zdjęcie' : '', c.notatka ? 'notatka' : ''].filter(Boolean).join(', '))}</option>`).join('');
  };
  /* „+ Nowe” (2026-12-10, słownik „Zadania”): jedno wejście w Zadaniach i na Pulpicie — Zadanie, Zadanie cykliczne, Zadanie
     powtarzające się, Zadanie zapisane. Jeden dostępny wybór = przycisk otwiera go od razu, bez listy. */
  const listaNowe = menu => menu.querySelector('.nowe-menu-lista');
  const zamknijNowe = (wyjatek) => {
    for (const m of document.querySelectorAll('.nowe-menu')) if (m !== wyjatek) {
      listaNowe(m).hidden = true;
      m.querySelector(':scope > button').setAttribute('aria-expanded', 'false');
    }
  };
  for (const menu of document.querySelectorAll('.nowe-menu')) {
    const przycisk = menu.querySelector(':scope > button');
    przycisk.addEventListener('click', ev => {
      ev.stopPropagation();
      const widoczne = [...listaNowe(menu).querySelectorAll('[data-nowe]')].filter(b => !b.hidden);
      if (widoczne.length === 1) { zamknijNowe(null); nowe(widoczne[0].dataset.nowe); return; }
      const otworz = listaNowe(menu).hidden;
      zamknijNowe(menu);
      listaNowe(menu).hidden = !otworz;
      przycisk.setAttribute('aria-expanded', String(otworz));
      if (otworz && widoczne[0]) widoczne[0].focus();
    });
    listaNowe(menu).addEventListener('click', ev => {
      const b = ev.target.closest('[data-nowe]');
      if (!b) return;
      ev.stopPropagation();
      zamknijNowe(null);
      nowe(b.dataset.nowe);
    });
    menu.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !listaNowe(menu).hidden) { zamknijNowe(null); przycisk.focus(); } });
  }
  document.addEventListener('click', () => zamknijNowe(null));
  function nowe(rodzaj) {
    if (rodzaj === 'zadanie') Panel.noweZlecenie(null);
    else if (Panel.widoki.stale) Panel.widoki.stale.nowe(rodzaj);
  }
  // D72: podpowiedź z zapisanych uzupełnia pusty opis — kierownik opisuje po swojemu, jeśli chce inaczej.
  // Właściciel 2026-10-15: „opisuję (jeśli chcę inaczej niż jak są zapisane) i wybieram, co wymagam” — podpowiedź ustawia
  // swoje domyślne wymagania (📷 📝), kierownik je potem zmienia; tak samo w checkliście i w „Nowe zapisane”.
  fz.tytul.addEventListener('change', () => {
    const c = W.gotowaCzynnosc(fz.tytul.value, hala.slowniki);
    if (!c) return;
    if (c.opis && !fz.opis.value.trim()) fz.opis.value = c.opis;
    fz.wymagaj_zdjecia.checked = !!c.zdjecie; fz.wymagaj_notatki.checked = !!c.notatka;
  });
  // Każde zamknięcie okna zdejmuje blokadę pól edycji — następne „Nowe zlecenie” zaczyna od zwykłego formularza.
  $('okno-zlecenia').addEventListener('close', () => { for (const pole of ['dzial', 'linia', 'maszyna']) fz[pole].disabled = false; });
  fz.dzial.addEventListener('change', () => {
    fz.wykonawca.innerHTML = opcje(osobyDzialu(fz.dzial.value), '— cały dział —');
    rysujOsobyZlecenia([]);
    rysujZmianyZlecenia(fz.na_zmiane.value);          // D104: zmiany Magazynu mają własne godziny
    rysujTezDzialy([...fz.querySelectorAll('input[name="tez_dzialy"]:checked')].map(x => x.value));
  });
  fz.na_zmiane.addEventListener('change', opisZmianyZlecenia);
  $('okno-zlecenia').addEventListener('close', () => { poZapisieZlecenia = null; });
  fz.linia.addEventListener('change', () => { fz.maszyna.innerHTML = opcje(maszynyLinii(fz.linia.value), '— żadna —'); rysujMaszynyZlecenia([]); });
  $('zlecenie-maszyny').addEventListener('change', synchMaszyny);
  fz.maszyna.addEventListener('change', () => pokazSkan(fz));
  fz.addEventListener('submit', W.przyWysylce(async ev => {
    ev.preventDefault();
    const blad = t => { const b = fz.querySelector('.blad'); b.textContent = t; b.hidden = false; };
    const dane = { tytul: fz.tytul.value.trim(), dzial: fz.dzial.value, priorytet: fz.pilne.checked ? 'pilne' : 'normalny',
                   wymagaj_zdjecia: fz.wymagaj_zdjecia.checked, wymagaj_notatki: fz.wymagaj_notatki.checked };
    for (const pole of ['opis', 'linia', 'maszyna', 'wykonawca', 'stale']) if (fz[pole].value.trim()) dane[pole] = fz[pole].value.trim();
    // D56: kilka maszyn — lista `maszyny`, `maszyna` = pierwsza; czynność, która zaliczy zlecenie sama.
    const maszynyZ = [...fz.querySelectorAll('input[name="maszyny"]:checked')].map(x => x.value);
    if (!fz.edycja.value) {
      if (maszynyZ.length) dane.maszyna = maszynyZ[0]; else delete dane.maszyna;
      if (maszynyZ.length > 1) dane.maszyny = maszynyZ;
      if (fz.czynnosc.value) dane.czynnosc = fz.czynnosc.value;
    }
    if (fz.wymagaj_skanu.checked && dane.maszyna) dane.wymagaj_skanu = true;
    const edycja = fz.edycja.value;
    try {
      if (edycja) {
        // Zmiana planu (D47): wszystkie pola do zmiany naraz — puste czyści (null), dział, linia i maszyna zostają.
        const plan = W.planZFormularza({ dzien: fz.plan_dzien.value, godzina: fz.plan_godzina.value, zmiany: hala.slowniki.zmiany, teraz: hala.teraz() });
        if (plan.blad) { blad(plan.blad); return; }
        if (!plan.na) { blad('Wybierz dzień startu — albo zamknij okno i użyj „Zleć teraz”.'); return; }
        const po = W.terminPoZFormularza(fz.termin_po.value, fz.termin_po_jedn.value);
        if (po.blad) { blad(po.blad); return; }
        await hala.zapisz('zlecenie.plan_zmieniony', edycja, { tytul: dane.tytul, opis: dane.opis || '', priorytet: dane.priorytet,
          wykonawca: dane.wykonawca || '', zaplanowane_na: plan.na, termin_po_min: po.min, termin: null,
          wymagaj_zdjecia: dane.wymagaj_zdjecia, wymagaj_notatki: dane.wymagaj_notatki, wymagaj_skanu: fz.wymagaj_skanu.checked });
        $('okno-zlecenia').close();
        komunikat(`Zmienione — zleci się ${plan.opis}`, 'ok');
        return;
      }
      // UI etap 2: nowe zlecenie idzie do działu od razu. D55: „Na zmianę” — trwająca zmiana: od razu z terminem do jej
      // końca; późniejsza: zaplanowane na jej start (dział zobaczy je wtedy). Kilka osób — każda dostaje osobne zlecenie.
      if (fz.termin.value) dane.termin = lokalnyNaIso(fz.termin.value);
      if (!$('zlecenie-codziennie').hidden) {
        if (fz.przypominaj_codziennie.checked) dane.przypominaj_codziennie = true;
        if (fz.codzienny_postep.checked) dane.codzienny_postep = true;
      }
      if (fz.od.value) {
        dane.od = lokalnyNaIso(fz.od.value);
        if (dane.termin && Date.parse(dane.od) >= Date.parse(dane.termin)) { blad('„Od kiedy można zrobić” musi być wcześniej niż termin.'); return; }
      }
      delete dane.wykonawca;
      const osoby = [...fz.querySelectorAll('input[name="osoby"]:checked')].map(x => x.value);
      // Zaplanowane na wybrany dzień (zamiast „Na zmianę”): zlecenie.zaplanowane z godziną startu i terminem po starcie.
      let planNa = null, planPo = null;
      if (fz.plan_dzien.value) {
        const pl = W.planZFormularza({ dzien: fz.plan_dzien.value, godzina: fz.plan_godzina.value, zmiany: hala.slowniki.zmiany, teraz: hala.teraz() });
        if (pl.blad) { blad(pl.blad); return; }
        if (!mozeWyslac('zlecenie.zaplanowane')) { blad('Na później zleca tylko Kierownik zakładu.'); return; }
        planNa = pl.na;
        planPo = W.terminPoZFormularza(fz.termin_po.value, fz.termin_po_jedn.value);
        if (planPo.blad) { blad(planPo.blad); return; }
      }
      const zm = fz.na_zmiane.value && !planNa ? W.naZmiane(fz.na_zmiane.value, hala.slowniki, hala.teraz(), fz.dzial.value) : null;
      if (zm) dane.zmiana = fz.na_zmiane.value;
      if (wstepneZgloszenie) dane.zgloszenie = wstepneZgloszenie;
      if (zm && !zm.biezaca && !mozeWyslac('zlecenie.zaplanowane')) { blad('Na późniejszą zmianę zleca tylko kierownik — wybierz „teraz”.'); return; }
      if (planNa && dane.termin && Date.parse(dane.termin) <= Date.parse(planNa)) { blad('Termin musi być po dniu i godzinie startu.'); return; }
      const ids = [];
      // D76: „Też dla działów” — każdy dział swoje; zlecenie kierownika zakładu dla UR/KJ bez osoby — do kierownika działu.
      const tez = [...fz.querySelectorAll('input[name="tez_dzialy"]:checked')].map(x => x.value);
      const doZapisu = W.zleceniaDzialow(dane, { dzialy: [dane.dzial, ...tez], osoby, role: roleJa(), stale: hala.kontrakt.stale || {} });
      if (!doZapisu.length) { blad('Ten dział zleca Kierownik zakładu — wybierz swój dział.'); return; }
      // Zdjęcia wysyłamy dopiero po wszystkich sprawdzeniach — błąd w formularzu nie zostawia osieroconych plików.
      const zdjeciaIds = await zdjeciaPola(fz.zdjecie);
      for (const d1 of doZapisu) {
        if (zdjeciaIds.length) d1.zdjecia = zdjeciaIds;
        const id = hala.nowyId();
        if (planNa) {
          d1.zaplanowane_na = planNa;
          if (!d1.termin && planPo.min) d1.termin_po_min = planPo.min;
          await hala.zapisz('zlecenie.zaplanowane', id, d1);
        } else if (zm && !zm.biezaca) {
          d1.zaplanowane_na = new Date(zm.start).toISOString();
          if (!d1.termin) d1.termin_po_min = Math.max(1, Math.round((zm.koniec - zm.start) / 60000));
          await hala.zapisz('zlecenie.zaplanowane', id, d1);
        } else {
          if (zm && !d1.termin) d1.termin = new Date(zm.koniec).toISOString();
          await hala.zapisz('zlecenie.utworzone', id, d1);
        }
        ids.push(id);
      }
      if (poZapisieZlecenia) { const fn = poZapisieZlecenia; poZapisieZlecenia = null; await fn(ids[0]); }
      // „Zapisz też na później” (2026-10-13): zapisane POJEDYNCZE — kierownik zleca je znowu „Zleć teraz”, ile razy chce.
      let zapisane = false;
      if (!$('zlecenie-zapisz-tez').hidden && fz.zapisz_tez.checked) {
        const s = W.stalyZFormularza(Object.assign(W.stalyZZlecenia({ dane }), { aktywny: true }), hala.slowniki, null, hala.pracownik.id);
        if (!s.bledy.length) {
          await hala.zapisz('slownik.zapisany', `zlecenia_stale/${s.kod}`, { slownik: 'zlecenia_stale', klucz: s.kod, wartosc: s.wartosc });
          zapisane = true;
        }
      }
      $('okno-zlecenia').close();
      const doKier = doZapisu.some(d => d.do_kierownika);
      // Audyt końcowy 18.12: kto rozdzieli — nazwa funkcji z kontraktu (UR: Lider Utrzymania Ruchu, KJ: Kierownik Kontroli Jakości, Magazyn:
      // Lider Magazynu); kilka działów naraz — „lider działu”.
      const rozdzieli = W.ktoRozdzieli(doZapisu, hala.kontrakt, Hala.nazwaRoliMenu);
      komunikat(`${ids.length > 1 ? (tez.length ? `Zlecone ${ids.length} — każdy dział ma swoje` : `Zlecone ${ids.length} osobom`)
        : planNa ? `Zaplanowane — dział zobaczy je ${W.planZFormularza({ dzien: fz.plan_dzien.value, godzina: fz.plan_godzina.value, zmiany: hala.slowniki.zmiany, teraz: 0 }).opis || ''}`
        : zm && !zm.biezaca ? `Zaplanowane — dział zobaczy je o ${W.godzina(zm.start)}` : doKier ? `Zlecone — ${rozdzieli} je rozdzieli` : 'Zlecone'}${zapisane ? ' i zapisane w „Zapisane”' : ''}`, 'ok');
      Panel.pokazZlecenia('otwarte', 'biezace');
    } catch (e) { blad(komunikatBledu(e)); }
  }));

  // Zgłoszenie awarii z Panelu — trafia do UR jak od lidera (awaria.zgloszona).
  const fa = $('formularz-awarii');
  const MASZYNA_WYBIERZ = '— wybierz —';

  /* Pole zdjęcia (hala.css → .hala-zdjecie): przycisk „📷 Dodaj zdjęcie” zamiast surowego „Wybierz plik / Nie wybrano
     pliku”. Po wyborze — miniatura, nazwa pliku i „Zmień zdjęcie”; reset formularza (nowe okno) wraca do pustego. */
  /* Właściciel 2026-10-26: „opcje dodawania większej ilości zdjęć do zlecenia”. Telefon robi jedno zdjęcie na raz, więc
     pole zbiera je w kolejce (do MAKS_ZDJEC_FORMULARZA, jak przy wykonaniu w zlecenia.js): każde ma miniaturę i ✕. Pliki
     czyta zdjeciaPola(input) przy wysyłce. */
  const MAKS_ZDJEC_FORMULARZA = 9;                    // właściciel 2026-11-24: „Limit to 9 zdjęć”
  const plikiPola = new WeakMap();
  /* D91: maks() — ile nowych zdjęć jeszcze wolno (okno „Zmień” liczy też zdjęcia już dołączone do zlecenia);
     bez opcji — MAKS_ZDJEC_FORMULARZA. Zwraca pokaz(), żeby okno mogło przerysować licznik po zmianie listy obok. */
  function poleZdjecia(input, opcje) {
    const maksNowych = () => Math.max(0, opcje && opcje.maks ? opcje.maks() : MAKS_ZDJEC_FORMULARZA);
    const pole = input.closest('.hala-zdjecie');
    const napis = pole.querySelector('[data-zdjecie-napis]'), img = pole.querySelector('.hala-zdjecie-miniatura');
    const nazwa = pole.querySelector('.hala-zdjecie-nazwa');
    // Zgłoszenie właściciela 2026-11-26: przy zlecaniu zdjęcie „natychmiast z aparatu jak lider” ALBO z galerii. Na telefonie (dotyk) obok
    // przycisku z galerii dochodzi drugi — z aparatem (capture); oba zasilają tę samą listę zdjęć. Na komputerze zostaje jeden przycisk.
    const dotyk = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    let aparat = null;
    if (dotyk) {
      const etykieta = input.closest('label.hala-zdjecie-przycisk');
      aparat = document.createElement('input');
      aparat.type = 'file'; aparat.accept = 'image/*'; aparat.setAttribute('capture', 'environment'); aparat.setAttribute('aria-label', 'Dodaj zdjęcie z aparatu');
      const przycisk = document.createElement('label');
      przycisk.className = 'hala-zdjecie-przycisk';
      // K-H1-bis (właściciel 2026-12-07): jak w aplikacjach hali — przycisk aparatu nazywa się „Dodaj zdjęcie” (wcześniej inny napis).
      const tekst = document.createElement('span'); tekst.innerHTML = ik('aparat') + 'Dodaj zdjęcie';
      przycisk.append(aparat, tekst);
      etykieta.before(przycisk);
      napis.innerHTML = ik('galeria') + 'Z galerii';
    }
    // Pusta ikona z index.html (<span class="ik" data-ikona>) bywa jeszcze niewypełniona, a pokaz() przywraca ten napis po każdej
    // zmianie — wtedy „Dodaj zdjęcie” traciło ikonę (komputer). Wypełniamy ją tu, zanim zapamiętamy napis.
    napis.querySelectorAll('.ik[data-ikona]:empty').forEach(s => { s.outerHTML = ik(s.dataset.ikona, +s.dataset.rozmiar || 16); });
    const pusto = { napis: napis.innerHTML, nazwa: nazwa.textContent };
    const pliki = [];
    plikiPola.set(input, pliki);
    const miniatury = document.createElement('div');
    miniatury.className = 'hala-zdjecie-lista';
    pole.appendChild(miniatury);
    let adresy = [];
    img.hidden = true;                                        // jedna duża miniatura zastąpiona listą
    const pokaz = () => {
      adresy.forEach(a => URL.revokeObjectURL(a)); adresy = [];
      miniatury.textContent = '';
      pliki.forEach((plik, i) => {
        const a = URL.createObjectURL(plik); adresy.push(a);
        const poz = document.createElement('span'); poz.className = 'hala-zdjecie-poz';
        const im = document.createElement('img'); im.alt = ''; im.src = a;
        const x = document.createElement('button'); x.type = 'button'; x.className = 'maly'; x.innerHTML = ik('zamknij'); x.setAttribute('aria-label', 'Usuń zdjęcie');
        x.addEventListener('click', () => { pliki.splice(i, 1); pokaz(); });
        poz.append(im, x); miniatury.appendChild(poz);
      });
      const maks = maksNowych();
      if (pliki.length > maks) pliki.length = maks;             // po dołożeniu w liście obok nie przekraczamy limitu
      const ikonaGlowna = aparat ? 'galeria' : 'aparat';
      napis.innerHTML = !maks && !pliki.length ? ik(ikonaGlowna) + 'Komplet' : !pliki.length ? pusto.napis : pliki.length < maks ? ik(ikonaGlowna) + (aparat ? 'Z galerii' : 'Dodaj kolejne') : ik(ikonaGlowna) + 'Komplet';
      nazwa.textContent = pliki.length ? `${pliki.length} z ${maks}` : pusto.nazwa;
      input.disabled = pliki.length >= maks;
      if (aparat) aparat.disabled = pliki.length >= maks;
    };
    const dolacz = pole => () => {
      for (const plik of Array.from(pole.files || [])) if (pliki.length < maksNowych()) pliki.push(plik);
      pole.value = '';                                        // kolejne zdjęcie z tego samego pola nie zastąpi poprzednich
      pokaz();
    };
    input.addEventListener('change', dolacz(input));
    if (aparat) aparat.addEventListener('change', dolacz(aparat));
    // „reset” przychodzi PRZED wyczyszczeniem pól — stan czytamy chwilę później.
    input.form.addEventListener('reset', () => setTimeout(() => { pliki.length = 0; pokaz(); }, 0));
    return pokaz;
  }
  async function zdjeciaPola(input) {
    const ids = [];
    for (const plik of plikiPola.get(input) || []) ids.push(await hala.dodajPlik(plik));
    return ids;
  }
  poleZdjecia(fz.zdjecie);
  poleZdjecia(fa.zdjecie);
  // D91: to samo pole w oknie „Zmień” trwającego zlecenia (stale.js) — tam limit liczy też zdjęcia już dołączone.
  Panel.poleZdjecia = poleZdjecia;
  Panel.zdjeciaPola = zdjeciaPola;
  Panel.MAKS_ZDJEC_FORMULARZA = MAKS_ZDJEC_FORMULARZA;
  $('menu-awaria').addEventListener('click', () => {
    // Bez maszyn w oknie nie ma czego wybrać (przegląd 2026-10-12) — mówimy, gdzie je dodać, zamiast otwierać puste okno.
    const brak = W.brakMaszyn(hala.slowniki);
    if (brak) { komunikat(brak, 'uwaga'); return; }
    fa.reset();
    const wiele = pokazPolaLinii(fa);
    // Schowane pole nie może być wymagane: przeglądarka nie pokaże przy nim błędu, tylko po cichu wstrzyma „Zgłoś do UR”.
    fa.linia.required = wiele;
    fa.linia.innerHTML = opcje(W.liniePolaAwarii(linieLista(), hala.slowniki));      // P09: + „Bez linii (Magazyn, wózki, inne)”
    // Szlif UI 2026-10-12: maszyna NIE jest wybrana z góry — pierwsza z listy po cichu szła do UR, gdy kierownik
    // zapomniał zmienić pole. „— wybierz —” ma pustą wartość, więc required każe wybrać.
    fa.maszyna.innerHTML = opcje(maszynyLinii(wiele ? fa.linia.value : ''), MASZYNA_WYBIERZ);
    pokazDuplikatAwarii();
    // Jedna linia (D51): zatrzymujący priorytet nazywa się „Maszyna stoi” (W.priorytetyDoWyboru).
    // P10 (decyzja właściciela 10.12): priorytet też „— wybierz —” (wymagany) — dawniej z góry „Zatrzymanie linii” (alarm, dźwięk).
    fa.priorytet.innerHTML = opcje(W.priorytetyDoWyboru(hala.kontrakt.stale, hala.slowniki), '— wybierz —');
    otworzOkno($('okno-awarii'));
  });
  fa.linia.addEventListener('change', () => { fa.maszyna.innerHTML = opcje(maszynyLinii(fa.linia.value), MASZYNA_WYBIERZ); pokazDuplikatAwarii(); });
  /* Etap 6b: wybrana maszyna ma już otwartą awarię → „Maszyna X ma już otwartą awarię od 14:20 (Jan K.). Dodać do niej?”.
     Tylko podpowiedź — przycisk wysyłki zostaje i zgłasza osobną awarię; bez danych o awariach (offline) podpowiedzi nie ma. */
  function pokazDuplikatAwarii() {
    const box = $('awaria-duplikat'), wyslij = fa.querySelector('[type="submit"]');
    const a = Hala.otwartaAwariaMaszyny(hala.obiekty('awaria'), fa.maszyna.value);
    const moze = Hala.mozeDopisacDoAwarii(hala.pracownik, hala.kontrakt);
    box.hidden = !a;
    wyslij.textContent = a ? (moze ? 'Zgłoś osobną' : 'Zgłoś mimo to') : 'Zgłoś do Utrzymania Ruchu';
    if (!a) return;
    box.querySelector('p').textContent = Hala.podpowiedzODuplikacie(a, { slowniki: hala.slowniki, pracownicy: hala.pracownicy, mozeDopisac: moze });
    box.querySelector('[data-dopisz]').hidden = !moze;
  }
  fa.maszyna.addEventListener('change', pokazDuplikatAwarii);
  $('awaria-duplikat').querySelector('[data-dopisz]').addEventListener('click', W.przyWysylce(async () => {
    const a = Hala.otwartaAwariaMaszyny(hala.obiekty('awaria'), fa.maszyna.value);
    if (!a) { pokazDuplikatAwarii(); return; }
    try {
      // Notatka i zdjęcia trafiają do otwartej awarii jako notatka dla UR (awaria.komentarz) — bez drugiego licznika przestoju.
      const dane = { tekst: fa.opis.value.trim() || 'Ponowne zgłoszenie — maszyna dalej nie działa.' };
      { const ids = await zdjeciaPola(fa.zdjecie); if (ids.length) dane.zdjecia = ids; }
      await hala.zapisz('awaria.komentarz', a.id, dane);
      $('okno-awarii').close();
      komunikat(`Dodane do otwartej awarii${a.numer ? ' ' + a.numer : ''}`, 'ok');
    } catch (e) { const b = fa.querySelector('.blad'); b.textContent = komunikatBledu(e); b.hidden = false; }
  }));
  fa.addEventListener('submit', W.przyWysylce(async ev => {
    ev.preventDefault();
    if (!fa.maszyna.value) { const b = fa.querySelector('.blad'); b.textContent = 'Wybierz maszynę.'; b.hidden = false; fa.maszyna.focus(); return; }
    if (!fa.priorytet.value) { const b = fa.querySelector('.blad'); b.textContent = 'Wybierz priorytet.'; b.hidden = false; fa.priorytet.focus(); return; }
    try {
      // D47: zdjęcie i notatka nieobowiązkowe — bez nich zgłoszenie idzie tak samo (przestój liczy się od „Zgłoś”).
      // Pole linii schowane (jedna linia) — awaria idzie na linię maszyny; wózek — do Magazynu (W.miejsceAwarii, test 1–9.12).
      const dane = Object.assign(W.miejsceAwarii(hala.slowniki, fa.maszyna.value, fa.linia.value), { maszyna: fa.maszyna.value, priorytet: fa.priorytet.value });
      if (fa.opis.value.trim()) dane.opis = fa.opis.value.trim();
      { const ids = await zdjeciaPola(fa.zdjecie); if (ids.length) dane.zdjecia = ids; }
      await hala.zapisz('awaria.zgloszona', hala.nowyId(), dane);
      $('okno-awarii').close();
      document.querySelector('.zakladki [data-widok="na-zywo"]').click();
    } catch (e) { const b = fa.querySelector('.blad'); b.textContent = komunikatBledu(e); b.hidden = false; }
  }));

  // ------------------------------------------------------------ sygnał: nowe zatrzymanie albo alert jakości

  /* Kierownik zakładu nie patrzy na monitor bez przerwy. Nowe zatrzymanie i nowy alert jakości (Quality Alert) migają
     na ekranie przez minutę i (gdy dźwięk jest włączony) dają krótki sygnał. Dźwięk przeglądarka
     wpuszcza dopiero po kliknięciu albo klawiszu na stronie — dlatego przycisk w nagłówku mówi,
     kiedy trzeba kliknąć. Na monitorze w biurze można tego uniknąć flagą Chrome (INSTRUKCJA §7). */
  const KLUCZ_DZWIEKU = 'hala.panel.dzwiek';
  const MIGANIE_MS = 60000;
  let znaneAlarmy = null;
  const swiezeDo = new Map();
  const swieze = klucz => (swiezeDo.get(klucz) || 0) > Date.now();
  const GD = () => window.GKDzwieki;
  const dzwiekGotowy = () => !!GD() && GD().gotowy();

  function dzwiekWlaczony() {
    const zapis = pamiec.czytaj(KLUCZ_DZWIEKU);
    // D55 (właściciel 2026-10-13: „wszyscy mają słyszeć pilne zadania i awarie”) — domyślnie włączony; wyłącza 🔕.
    return zapis === null ? true : zapis === '1';
  }
  // Wspólny zestaw dźwięków (gk-dzwieki.js) słucha przełącznika Panelu — 🔕 wycisza wszystko, także wibrację.
  if (GD()) GD().wlaczony(dzwiekWlaczony);

  function odblokujDzwiek() {
    if (GD()) {
      GD().odblokuj();
      const k = GD().kontekst();
      if (k && !k.panelRysuje) { k.panelRysuje = true; k.addEventListener('statechange', rysujDzwiek); }
    }
    rysujDzwiek();
  }
  for (const zd of ['pointerdown', 'keydown']) document.addEventListener(zd, odblokujDzwiek, { passive: true });

  /* R-5 (decyzja właściciela 2026-12-07): paska „Dźwięk wyłączony” już nie ma — stan pokazuje sam dzwonek w nagłówku. Dzwoniący
     (`dzwonek-dzwoni`) = dźwięk włączony i przeglądarka go wpuszcza; zwykły (`alerty`) = wyłączony albo przeglądarka czeka na pierwsze
     kliknięcie (wtedy wygląda jak wyłączony i sam zmienia się na dzwoniący po pierwszym kliknięciu w stronę). */
  let ostatniaTrescDzwieku = null;
  function rysujDzwiek() {
    const b = $('dzwiek');
    const wl = dzwiekWlaczony();
    const a = GD() && GD().kontekst ? GD().kontekst() : null;
    const stan = window.HalaNaglowek ? HalaNaglowek.stanDzwonka(wl, a ? a.state : '') : (wl && dzwiekGotowy() ? 'dzwoni' : 'cicho');
    const czeka = wl && stan !== 'dzwoni';
    // Konto ekranu (monitor w biurze, nikt nie klika) zachowuje napis „Włącz dźwięk” przy dzwonku, gdy przeglądarka trzyma dźwięk.
    const ekranKonto = !!(hala.pracownik && (hala.pracownik.role || []).includes('ekran'));
    // Audyt kodu 2026-11-30 (P7): rysujDzwiek woła się przy KAŻDYM dotknięciu strony (odblokujDzwiek) — treść przycisku podmieniamy tylko przy
    // zmianie stanu; inaczej ikona pod palcem znikała między pointerdown a click i przełącznik bywał „głuchy”.
    // 2026-12-10: ikona w .nag-ikona, pod nią podpis „Powiadomienia” i liczba nowych (HalaKonto.dzwonek) — zostają przy przerysowaniu.
    // Konto ekranu: podpis mówi o dźwięku („Włącz dźwięk”, gdy przeglądarka go trzyma), bo tam dzwonek dalej tylko przełącza dźwięk.
    const tresc = stan === 'dzwoni' ? ik('dzwonek-dzwoni', 18) : ik('alerty', 18);
    const miejsce = b.querySelector('.nag-ikona') || b;
    if (tresc !== ostatniaTrescDzwieku) { miejsce.innerHTML = tresc; ostatniaTrescDzwieku = tresc; }
    const podpis = b.querySelector('.nag-podpis');
    const napis = ekranKonto ? (czeka ? 'Włącz dźwięk' : 'Dźwięk') : 'Powiadomienia';
    if (podpis && podpis.textContent !== napis) podpis.textContent = napis;
    b.classList.toggle('dz-czeka', czeka && ekranKonto);
    b.dataset.stan = stan;
    const co = W.wieleLinii(hala.slowniki) ? 'zatrzymaniu linii' : 'zatrzymaniu maszyny';
    b.title = !ekranKonto ? `Powiadomienia — dźwięk ${stan === 'dzwoni' ? 'włączony' : czeka ? 'jeszcze nie działa (kliknij, aby włączyć)' : 'wyłączony'}`
      : stan === 'dzwoni' ? `Dźwięk włączony (awaria, ${co} — mocniej, pilne zadanie, alert jakości) — kliknij, aby wyłączyć`
      : (czeka ? 'Dźwięk jeszcze nie działa — kliknij, aby włączyć' : 'Dźwięk wyłączony — kliknij, aby włączyć');
    b.setAttribute('aria-label', b.title);
    // Przełącznik (aria-pressed) tylko u konta ekranu; u reszty dzwonek otwiera okno „Powiadomienia”.
    if (ekranKonto) { b.setAttribute('aria-pressed', String(stan === 'dzwoni')); b.removeAttribute('aria-haspopup'); }
    else { b.removeAttribute('aria-pressed'); b.setAttribute('aria-haspopup', 'dialog'); }
  }

  /* Kliknięcie przełącza to, co człowiek WIDZI: dzwoniący → wyłącz; zwykły → włącz (ten sam klucz hala.panel.dzwiek co dotąd), odblokuj
     i zagraj próbkę. Stan zapamiętany przy pointerdown na dzwonku — to samo dotknięcie odblokowuje dźwięk w całej stronie (odblokujDzwiek
     na dokumencie) i bez tego dzwonek zdążyłby zmienić się na dzwoniący przed „click”, a klik by go od razu wyłączył. */
  let stanPrzyDotknieciu = null;
  $('dzwiek').addEventListener('pointerdown', () => { stanPrzyDotknieciu = $('dzwiek').dataset.stan; });
  // Recenzja 7.12 (nr 6): palec zjechał z dzwonka (bez „click”) — zapamiętany stan nie może przejść na następne kliknięcie (np. klawiaturą).
  for (const typ of ['pointercancel', 'pointerleave']) $('dzwiek').addEventListener(typ, () => { stanPrzyDotknieciu = null; });
  /* Od 2026-12-10 (właściciel) dzwonek z podpisem „Powiadomienia” otwiera okno: lista powiadomień, a na dole ustawienia — powiadomienia
     (także przy zamkniętym Panelu) i dźwięki z tym samym przełącznikiem co dotąd (klucz hala.panel.dzwiek). Konto ekranu (monitor bez
     myszy i bez powiadomień) — dzwonek dalej tylko przełącza dźwięk, jak przed zmianą. */
  const ustawDzwiek = wl => {
    pamiec.zapisz(KLUCZ_DZWIEKU, wl ? '1' : '0');
    odblokujDzwiek();
    if (dzwiekWlaczony()) setTimeout(() => { if (GD()) GD().zagraj('pilne'); rysujDzwiek(); }, 150);
  };
  // Wpis z listy powiadomień → ten sam ekran co dotknięte powiadomienie (obsluzAdres): awaria — Pulpit, BHP — lista BHP, alarm huba (A7,
  // administracja.js) — Ustawienia z częścią do naprawy, reszta — Zadania.
  const ADRESY_POWIADOMIEN = { awaria: '#pilne', bhp: '#bhp', zlecenie: '#zlecenia', alarm: '#administracja', poranek: '#pulpit' };
  /* Poranne podsumowanie (właściciel 2026-12-17, karta 12): hub liczy je o 7:00 w dzień pracy zakładu (w pierwszy dzień pracy tygodnia — cały
     poprzedni tydzień) i wysyła push; tu ten sam wpis trafia do dzwonka „Powiadomienia” Menedżera, Prezesa i Kierownika zakładu (GET
     /api/v1/panel/poranek, sam odczyt). Raz na dzień (klucz z datą — HalaKonto nie dodaje drugi raz), tylko dzisiejsze, klik → Pulpit.
     Sprawdzane po zalogowaniu i co 10 minut (Panel otwarty od wczoraj dostaje poranek bez odświeżania). */
  const ROLE_PORANKA = ['admin', 'kierownik', 'prezes'];
  let poranekCzas = 0;
  async function wczytajPoranek() {
    const role = (hala.pracownik && hala.pracownik.role) || [];
    if (!window.HalaKonto || !HalaKonto.dodajPowiadomienie || !role.some(r => ROLE_PORANKA.includes(r))) return;
    poranekCzas = Date.now();
    let p = null;
    try { p = (await hala.zapytaj('GET', '/api/v1/panel/poranek')).poranek; } catch (e) { return; }   // bez sieci — spróbujemy za 10 min
    const l = Hala.lokalny(hala.teraz ? hala.teraz() : Date.now());
    const dzis = `${l.rok}-${String(l.miesiac).padStart(2, '0')}-${String(l.dzien).padStart(2, '0')}`;
    if (!p || p.dzien !== dzis) return;
    HalaKonto.dodajPowiadomienie(hala, { klucz: `poranek|${p.dzien}`, rodzaj: 'poranek', tytul: p.tytul || 'Podsumowanie',
                                         tresc: p.tresc || '', adres: '#pulpit', pilne: false });
  }
  hala.na('sesja', s => { if (s && s.zalogowany) setTimeout(wczytajPoranek, 0); });
  setInterval(() => { if (hala.zalogowany() && Date.now() - poranekCzas >= 10 * 60000) wczytajPoranek(); }, 60000);
  function otworzPowiadomienia() {
    HalaKonto.oknoPowiadomien(hala, {
      opis: 'Gdy Twoje zadanie jest po terminie — także przy zamkniętej aplikacji.', lokalne: false, komunikat,
      dzwiek: { wlaczony: dzwiekWlaczony, ustaw: ustawDzwiek },
      idz: w => { location.hash = ADRESY_POWIADOMIEN[w.rodzaj] || '#zlecenia'; obsluzAdres(); },
    });
  }
  HalaKonto.dzwonek($('dzwiek'), hala);
  $('dzwiek').addEventListener('click', () => {
    const widac = stanPrzyDotknieciu || $('dzwiek').dataset.stan;
    stanPrzyDotknieciu = null;
    if (!document.body.classList.contains('tryb-ekran')) { odblokujDzwiek(); otworzPowiadomienia(); return; }
    ustawDzwiek(widac !== 'dzwoni');
  });

  // D55: awarie (każda, zatrzymanie — mocniej) i pilne zadania kierownika — dwa różne dźwięki ze wspólnego dzialania.js.
  // D59: także incydent i sytuacja potencjalnie wypadkowa (BHP) — gong jak pilne zadanie.
  if (window.HalaDzwieki) window.HalaDzwieki.sledz(hala, { awarie: true, bhp: true, zlecenia: () => ({ dzial: 'kierownik' }), wlaczony: dzwiekWlaczony });
  // D77: reakcje kierownika przy zadaniach, które ta osoba robi w Panelu („▶ Wykonaj”); konto ekranu — bez (reakcje.js).
  if (window.HalaReakcje) window.HalaReakcje.sledz(hala);
  // D94: „Zamknąć zmianę?” także dla kierownika/menedżera, który sam przyjął checklistę zmianową.
  if (window.HalaZlecenia && window.HalaZlecenia.pilnujZamkniecia) window.HalaZlecenia.pilnujZamkniecia(hala, {});

  function sprawdzAlarmy(wiersze, incydenty, pilneZgloszenia) {
    const a = W.noweAlarmy(znaneAlarmy, wiersze, incydenty, pilneZgloszenia);
    znaneAlarmy = a.znane;
    if (!a.nowe.length) return;
    for (const n of a.nowe) swiezeDo.set((n.rodzaj === 'alert' ? 'alert|' : n.rodzaj === 'zgloszenie' ? 'zgloszenie|' : 'awaria|') + n.id, Date.now() + MIGANIE_MS);
    // Alert jakości: „pilne” ze wspólnego zestawu (dawny osobny sygnał 2 × 660 Hz był trzecim dźwiękiem spoza D55).
    // Właściciel 2026-11-26: nowe pilne zgłoszenie do decyzji tej osoby — ten sam dźwięk „pilne”.
    if (a.nowe.some(n => n.rodzaj === 'alert' || n.rodzaj === 'zgloszenie') && !a.nowe.some(n => n.rodzaj === 'zatrzymanie') && GD()) GD().zagraj('pilne');
    setTimeout(narysuj, MIGANIE_MS + 100);            // zdjąć miganie, gdy nic innego nie przerysuje
  }

  // ------------------------------------------------------------ monitor bez myszy: długie listy

  /* Na monitorze listy przewijają się w swoich sekcjach, a monitor nie ma myszy. Dopisek „jeszcze N”
     mówi, że coś jest niżej, a na koncie ekranu listy same przewijają się stronami co 12 s. */
  const LISTY_JESZCZE = [['lista-awarii', 'jeszcze-awarie', 'awarie']];
  /* K-P2 (wybór właściciela 2026-12-07): na monitorze lista awarii bierze całą resztę ekranu pod kartami zmiany (panel.css), a wiersz
     ucięty w połowie jest gorszy niż brak wiersza — lista kończy się więc równo pod ostatnim wierszem, który mieści się w całości.
     Tylko tam, gdzie lista nie ma własnego paska przewijania (monitor ≥ 1100 px); gdzie indziej nic nie zmienia. */
  const listaMonitora = el => document.body.classList.contains('tryb-ekran') && getComputedStyle(el).overflowY === 'hidden';
  const poczatekWiersza = (el, c) => c.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;   // offsetTop liczyłby od sekcji
  // Ile pikseli ma lista do dołu swojej sekcji (bez dopisku, jeśli jest pokazany). Liczone z sekcji, nie z listy — listy nie trzeba wtedy
  // „rozpinać” przed pomiarem, a rozpięta na ostatniej stronie cofnęłaby przewinięcie i ucięła górny wiersz.
  function miejsceListy(el, znak) {
    const sekcja = el.parentElement, s = getComputedStyle(sekcja);
    let dolSekcji = sekcja.getBoundingClientRect().bottom;
    // 2026-12-12: awarie stoją NAD kartami zmiany (panel.css: kolumna flex) i sekcja ma wysokość swojej listy — jej dołu nie da się więc
    // zmierzyć (przycięta lista sama by ją zmniejszała). Liczymy go z ekranu: wszystko nad kartami zmiany w ich pełnej wysokości (K-P2:
    // karty zawsze całe), ale nie mniej niż 122 px sekcji (nagłówek, jeden wiersz, dopisek — to samo minimum co w CSS).
    const kol = sekcja.parentElement, ks = getComputedStyle(kol);
    if (ks.display === 'flex') {
      const karty = kol.querySelector(':scope > .obchody'), srodek = karty && karty.querySelector('#kafelki');
      const pelne = karty && !karty.hidden ? karty.offsetHeight + (srodek ? srodek.scrollHeight - srodek.clientHeight : 0) + (parseFloat(ks.rowGap) || 0) : 0;
      dolSekcji = Math.max(sekcja.getBoundingClientRect().top + 122, kol.getBoundingClientRect().bottom - parseFloat(ks.paddingBottom) - pelne);
    }
    let dol = dolSekcji - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth);
    if (znak && !znak.hidden) { const z = getComputedStyle(znak); dol -= znak.offsetHeight + parseFloat(z.marginTop) + parseFloat(z.marginBottom); }
    return Math.floor(dol - el.getBoundingClientRect().top);
  }
  // Przycina listę do wierszy, które mieszczą się w całości od bieżącego przewinięcia; zwraca, ile wierszy zostało niżej.
  function przytnijDoCalychWierszy(el, znak) {
    const wiersze = [...el.children].map(c => { const od = poczatekWiersza(el, c); return { od, po: od + c.offsetHeight }; });
    // Przewinięcie zawsze stoi na początku wiersza (po zniknięciu awarii przeglądarka mogła je cofnąć w środek).
    const pierwszy = wiersze.filter(w => w.od <= el.scrollTop + 2).pop() || wiersze[0];
    if (!pierwszy) { el.style.maxHeight = ''; return 0; }
    const gora = pierwszy.od, miejsce = miejsceListy(el, znak);
    let dol = 0, nizej = 0;
    for (const w of wiersze) {
      if (w.od < gora - 1) continue;
      if (!nizej && w.po - gora <= miejsce + 1) dol = w.po - gora; else nizej++;
    }
    el.style.maxHeight = `${Math.max(0, Math.ceil(dol))}px`;
    if (Math.abs(el.scrollTop - gora) > 1) el.scrollTop = gora;
    return nizej;
  }
  function pokazJeszcze() {
    for (const [lista, znacznik, rodzaj] of LISTY_JESZCZE) {
      const el = $(lista), znak = $(znacznik);
      if (listaMonitora(el)) {
        // Najpierw bez dopisku (może wszystko się mieści); gdy coś zostaje niżej, dopisek zabiera swoją linię i liczymy drugi raz.
        znak.hidden = true;
        let n = przytnijDoCalychWierszy(el, znak);
        if (n) {
          znak.textContent = W.napisJeszcze(n, rodzaj, true);
          znak.hidden = false;
          n = przytnijDoCalychWierszy(el, znak);
          znak.textContent = W.napisJeszcze(n, rodzaj, true);   // „i jeszcze 4 awarie” — bez szewronu, monitora nikt nie przewija
        }
        continue;
      }
      el.style.maxHeight = '';
      const dol = el.scrollTop + el.clientHeight;
      let n = 0;
      for (const c of el.children) if (poczatekWiersza(el, c) + c.offsetHeight > dol + 4) n++;
      znak.hidden = !n;
      const napis = W.napisJeszcze(n, rodzaj);
      znak.innerHTML = napis ? ik('szewron-dol', 14) + esc(napis) : '';   // „▼ Przewiń — jeszcze 2 awarie”
    }
  }
  window.addEventListener('resize', pokazJeszcze);
  // UI etap 4: dopisek da się kliknąć — przewija listę o stronę (na komputerze nie każdy szuka kółkiem w karcie).
  for (const [lista, znacznik] of LISTY_JESZCZE)
    $(znacznik).addEventListener('click', () => { const el = $(lista); el.scrollTo({ top: el.scrollTop + el.clientHeight - 40, behavior: 'smooth' }); });
  for (const lista of ['lista-awarii']) $(lista).addEventListener('scroll', pokazJeszcze, { passive: true });

  setInterval(() => {
    if (!document.body.classList.contains('tryb-ekran') || widokAktywny !== 'na-zywo') return;
    for (const el of [$('lista-awarii')]) {
      if (el.scrollHeight - el.clientHeight < 8) { el.scrollTop = 0; continue; }
      const koniec = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
      if (listaMonitora(el)) {
        // K-P2: strona = całe wiersze — następna zaczyna się od pierwszego wiersza, który się nie zmieścił (bez płynnego przesuwu).
        // Ostatnia strona bywa krótsza od miejsca: lista jest najpierw skracana do reszty wierszy, inaczej przeglądarka nie przewinie tak daleko.
        const dol = el.scrollTop + el.clientHeight;
        const nastepny = [...el.children].find(c => poczatekWiersza(el, c) + c.offsetHeight > dol + 4);
        const cel = koniec || !nastepny ? 0 : poczatekWiersza(el, nastepny);
        if (cel) el.style.maxHeight = `${Math.min(el.clientHeight, Math.ceil(el.scrollHeight - cel))}px`;
        el.scrollTop = cel;
        pokazJeszcze();
        continue;
      }
      el.scrollTo({ top: koniec ? 0 : el.scrollTop + el.clientHeight - 40, behavior: 'smooth' });
    }
  }, 12000);

  /* Co sekundę tylko liczniki przestoju i zegar — pełne przerysowanie co 20 s,
     bo kolory kafelków zmieniają się z upływem czasu, a nie tylko po zdarzeniu. */
  function tik() {
    if (!hala.zalogowany()) return;
    const teraz = hala.teraz();
    for (const el of document.querySelectorAll('.licznik-przestoju[data-od]')) {
      const od = +el.dataset.od;
      if (od) el.textContent = W.licznik(teraz - od);
    }
    $('zegar').textContent = W.godzina(teraz);
    if (hala.polaczenie.strumien || (hala.polaczenie.dociaganie && !hala.polaczenie.blad)) zapamietajPolaczenie(teraz);
  }
  setInterval(tik, 1000);
  setInterval(narysuj, 20000);

  // ------------------------------------------------------------ pasek połączenia (D15)

  function zapamietajPolaczenie(teraz) {
    ostatnioPolaczony = teraz;
    // Zapis co minutę wystarczy — pasek pokazuje HH:MM.
    if (!zapamietajPolaczenie.ostatni || teraz - zapamietajPolaczenie.ostatni > 60000) {
      zapamietajPolaczenie.ostatni = teraz;
      pamiec.zapisz(KLUCZ_POLACZENIA, String(teraz));
    }
  }

  /* Pasek (KONTRAKT §9): treść liczy W.pasekPolaczenia — „Brak połączenia od…”, „N czeka na wysłanie” (etap 3),
     „Nie wysłane: N” zawsze (D64 — ta sama nazwa co w Liderze, UR i KJ). Dotknięcie otwiera listę z powodami. */
  let kolejka = { oczekuje: 0, moje: 0, odrzucone: 0 };
  function rysujPasek(p) {
    const pasek = $('pasek');
    const zalogowany = hala.zalogowany();
    // Strumień działa albo sieć go zatrzymuje, ale hub odpowiada — dane są świeże, zapamiętujemy chwilę połączenia.
    if (zalogowany && (p.strumien || (p.dociaganie && !p.blad))) zapamietajPolaczenie(hala.teraz());
    // Tuż po otwarciu strumień dopiero się łączy — bez okresu łaski każde odświeżenie strony mignęłoby fałszywym „Brak połączenia”.
    const laska = Date.now() - START < START_LASKA_MS && p.online && !p.blad;
    const w = W.pasekPolaczenia({ zalogowany, polaczenie: p, kolejka, laska, ostatnio: ostatnioPolaczony, teraz: hala.teraz(),
                                  komputer: !(window.matchMedia && matchMedia('(max-width: 820px)').matches),   // D4: telefon krótko
                                  bezKolejki: !!document.getElementById('hala-czeka') });   // liczba w żółtym pasku (raz)
    pasek.className = 'hala-polaczenie ' + w.klasa;
    pasek.textContent = w.tekst;
    pasek.disabled = true;            // 14.12 (właściciel): pasek nie prowadzi już do „Nie wysłane” — odrzuconych zapisów nie pokazujemy
  }

  // ------------------------------------------------------------ monitor w biurze

  /* Monitor nie może gasnąć po 10 minutach. Wake Lock działa tylko na https/localhost
     i przepada po schowaniu karty — dlatego ponawiamy go po powrocie na kartę.     */
  let blokada = null;
  async function trzymajEkranWlaczony(wlacz) {
    if (!wlacz || !('wakeLock' in navigator)) return;
    try { if (!blokada) { blokada = await navigator.wakeLock.request('screen'); blokada.addEventListener('release', () => { blokada = null; }); } }
    catch (e) { /* brak zgody albo http — monitor ustawia się wtedy w systemie */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.body.classList.contains('tryb-ekran')) trzymajEkranWlaczony(true);
  });

  // ------------------------------------------------------------ start

  hala.na('zmiana', narysuj);
  hala.na('slowniki', () => { if (hala.zalogowany()) pokazAnalityke(); narysuj(); });   // zakładki analityki zależą od roli i kontraktu, nie od każdego zdarzenia
  hala.na('sesja', pokazSesje);
  hala.na('polaczenie', rysujPasek);
  hala.na('kolejka', k => {
    kolejka = k; rysujPasek(hala.polaczenie);
    if ($('okno-odrzucone').open) rysujOdrzucone();
  });
  /* Hub nie przyjął zapisu kierownika (np. brak uprawnień, zła maszyna) albo przyjął bez zmiany stanu (ktoś był
     szybszy) — wcześniej Panel milczał i kierownik myślał, że zlecenie poszło. */
  // Właściciel 2026-12-14: tylko autor na swoim urządzeniu, jeden krótki dymek (bez powodu, bez licznika); zapis przekazany za kogoś — nic.
  hala.na('odrzucone', e => { if (hala.mojZapis(e)) komunikat(Hala.ZAPIS_NIE_WSZEDL, 'blad'); });
  hala.na('ucieto', ({ typ, pokazano, razem }) => komunikat(`Pokazano ${pokazano} z ${razem} (${typ}) — zawęź filtry, bo liczby mogą być niepełne.`, 'uwaga'));
  hala.na('konflikt', e => { if (hala.mojZapis(e)) komunikat(`${e.zdarzenie ? nazwaTypu(e.zdarzenie.typ) : 'Zapis'}: ${e.uwaga} — sprawdź, co jest teraz.`, 'uwaga'); });

  /* K-P15 (wybór właściciela 2026-12-07): puste wymagane pole dostaje własny czerwony komunikat pod polem (jak błąd logowania) zamiast
     dymka przeglądarki „Wypełnij to pole.”, który wygląda inaczej w każdej przeglądarce. Zdarzenie „invalid” wysyła sama przeglądarka dla
     pól z atrybutem required — które pola są wymagane i czy formularz się wyśle, zostaje bez zmian; zmienia się tylko miejsce i wygląd komunikatu. */
  const tekstBleduPola = el => (!el.validity.valueMissing ? (el.validationMessage || 'Popraw to pole.')
    : el.tagName === 'SELECT' ? 'Wybierz z listy.' : el.type === 'file' ? 'Dodaj plik.' : 'Wypełnij to pole.');
  const zdejmijBladPola = el => {
    const b = (el.closest('label') || el.parentElement || document).querySelector('.blad-wymagane');
    if (b) b.remove();
    el.removeAttribute('aria-invalid');
  };
  let pierwszeZlePole = null;
  document.addEventListener('invalid', ev => {
    const el = ev.target;
    if (!el || !el.validity || !el.closest('#aplikacja, dialog')) return;      // logowanie ma własny komunikat pod formularzem
    ev.preventDefault();                                                        // bez dymka przeglądarki
    const miejsce = el.closest('label') || el.parentElement;
    let b = miejsce.querySelector('.blad-wymagane');
    if (!b) { b = document.createElement('span'); b.className = 'blad-pola blad-wymagane'; b.setAttribute('role', 'alert'); miejsce.append(b); }
    b.textContent = tekstBleduPola(el);
    el.setAttribute('aria-invalid', 'true');
    // Przeglądarka sama ustawiała kursor w pierwszym złym polu — robimy to samo (pole w zwiniętym „Więcej opcji” najpierw odsłaniamy).
    if (!pierwszeZlePole) {
      pierwszeZlePole = el;
      queueMicrotask(() => {
        const p = pierwszeZlePole; pierwszeZlePole = null;
        for (let d = p.closest('details:not([open])'); d; d = d.parentElement && d.parentElement.closest('details:not([open])')) d.open = true;
        try { p.focus({ preventScroll: true }); p.scrollIntoView({ block: 'nearest' }); } catch (e) { /* pole ukryte */ }
      });
    }
  }, true);
  for (const typ of ['input', 'change']) document.addEventListener(typ, ev => {
    const el = ev.target;
    if (el && el.validity && el.getAttribute('aria-invalid') === 'true' && el.validity.valid) zdejmijBladPola(el);
  }, true);
  // Okno otwierane od nowa (formularz.reset()) nie pokazuje komunikatów z poprzedniego razu. Recenzja 7.12 (nr 7): także zamknięcie okna —
  // część okien wypełnia się kodem bez reset(), więc komunikat z poprzedniego razu wracał. „close” nie bąbelkuje — słuchacz w fazie przechwytywania.
  const zdejmijBledyWymagane = el => {
    for (const b of el.querySelectorAll('.blad-wymagane')) b.remove();
    for (const p of el.querySelectorAll('[aria-invalid]')) p.removeAttribute('aria-invalid');
  };
  document.addEventListener('reset', ev => zdejmijBledyWymagane(ev.target), true);
  document.addEventListener('close', ev => { if (ev.target && ev.target.tagName === 'DIALOG') zdejmijBledyWymagane(ev.target); }, true);

  await hala.start();
  pokazSesje();
  rysujPasek(hala.polaczenie);
  // Po okresie łaski pasek musi powiedzieć prawdę, nawet gdy hala.js nie zgłosił jeszcze żadnej zmiany.
  setTimeout(() => rysujPasek(hala.polaczenie), START_LASKA_MS + 500);

  // Nowa wersja: odświeża sama (monitor w biurze z sesją 90 dni też), ale nie przy otwartym oknie (aktualizacja.js).
  HalaAktualizacja.pilnuj({ komunikat });
})();
