/* Panel Zarządczy GK — wspólne miary (D47): jak liczymy każdy wskaźnik i wybór zakresu dat.

   Panel → Wskaźniki i UR → KPI pokazują TE SAME definicje (jedno miejsce — ten plik), zgodne z kodem, który liczy
   (Hala.kpiAwarii / Hala.wskaznikiOkresu i bliźniaki w hubie, KONTRAKT §6.1, §6.3a, D37, D44):
       HalaMiary.DEFINICJE.mttr            // {nazwa, tekst}
       HalaMiary.title('mttr')             // tekst do atrybutu title (podpowiedź myszą)
       HalaMiary.przycisk('mttr')          // <button class="gk-i hala-info">i</button> — dotknięcie na telefonie pokazuje tekst
       HalaMiary.podlacz(el)               // jedno nasłuchiwanie dotknięć „i” w kontenerze (dymek: popover, Esc zamyka)
   Zakres dat (Panel → Wskaźniki → „Zakres”, UR → KPI → „Zakres”):
       HalaMiary.zakres('2026-09-01', '2026-09-30')   // {od, do (ms, doba zakładu, „do” włącznie), dni, opis} albo {blad}
       HalaMiary.pamiecZakresu('panel', () => hala.teraz())   // zapamiętany zakres z DZIŚ (hala.panel.zakres; inny dzień = brak)
   Wygląd: „i” = .gk-i z bloku GK-KAFELKI w hala.css (jedno „i” w rodzinie GK, 2026-12-07; .hala-info to haczyk zachowania),
   dymek .hala-info-dymek, zakres .hala-zakres. W kafelku „i” jest bezpośrednim dzieckiem .gk-kafelek (prawy górny róg). Ładowanie: po hala.js (daty zakładu z Hala.lokalny). */

(function (global) {
  'use strict';

  /* Definicje — po polsku, krótko, ale dokładnie tak, jak liczy kod. Zmieniasz regułę liczenia — zmień tekst tutaj. */
  const DEFINICJE = {
    awarie: { nazwa: 'Awarie',
      tekst: 'Awarie zgłoszone w wybranym okresie (wszystkie priorytety). Odwołane — fałszywy alarm — się nie liczą.' },
    zatrzymania: { nazwa: 'Zatrzymania linii',
      tekst: 'Awarie zgłoszone w okresie z priorytetem, który zatrzymuje linię („Zatrzymanie linii”, także po korekcie priorytetu przez Utrzymanie Ruchu). Odwołane się nie liczą.' },
    // D51: zakład z jedną (schowaną) linią — Panel mówi o maszynach. Ta sama liczba co „zatrzymania”, inna nazwa.
    zatrzymania_maszyn: { nazwa: 'Zatrzymania maszyn',
      tekst: 'Awarie zgłoszone w okresie z priorytetem, który zatrzymuje maszynę („Maszyna stoi”, także po korekcie priorytetu przez Utrzymanie Ruchu). Odwołane się nie liczą.' },
    przestoj: { nazwa: 'Przestój łącznie',
      tekst: 'Czas, przez który linie stały w okresie: od zgłoszenia awarii do potwierdzenia przez lidera, że linia ruszyła (trwająca — do teraz). Liczony 24/7, także gdy naprawa jest wstrzymana. Przycięty do okresu, więc liczy się też awaria zgłoszona wcześniej. Nakładające się awarie jednej linii liczą się raz; suma po liniach. Bez odwołanych.' },
    reakcja: { nazwa: 'Reakcja Utrzymania Ruchu (średnio)',
      tekst: 'Średni czas od zgłoszenia awarii do chwili, gdy Pracownik UR ją przyjął („Pracownik UR w drodze”) albo od razu zaczął naprawę. Z awarii zgłoszonych w okresie, które Utrzymanie Ruchu już przyjęło.' },
    mttr: { nazwa: 'Średni czas naprawy (MTTR)',
      tekst: 'Średni czas naprawy: od zgłoszenia awarii do „Zakończona przez Utrzymanie Ruchu”. Bez czekania na potwierdzenie lidera. Z awarii zgłoszonych w okresie i już zakończonych przez UR.' },
    mtbf: { nazwa: 'Średnio między awariami (MTBF)',
      tekst: 'Średni czas pracy maszyny między awariami zatrzymującymi linię: od potwierdzenia naprawy jednej do zgłoszenia następnej tej samej maszyny (awarie zgłoszone w okresie). Awarie bez zatrzymania nie przerywają pracy, a ponowne zgłoszenie w trakcie trwającej awarii to ta sama przerwa. „—”, gdy żadna maszyna nie miała w okresie dwóch takich awarii.' },
    braki: { nazwa: 'Braki w próbach',
      tekst: 'Suma braków ÷ suma sprawdzonych sztuk ze wszystkich prób (lidera i Kontroli Jakości) rozpoczętych w okresie, w procentach z jednym miejscem po przecinku.' },
    proby_okresu: { nazwa: 'Próby',
      tekst: 'Próby lidera i Kontroli Jakości rozpoczęte w wybranym okresie. Pod liczbą — suma sprawdzonych sztuk.' },
    // Dwie dawne definicje Wskaźników (okres = chwila ZLECENIA). Od 2026-12-10 (właściciel: „Jedna reguła »Zadania w terminie«”) Panel
    // → Wyniki ich nie pokazuje — zadania liczy tylko HalaWyniki (okres = TERMIN, definicje wyniki_* niżej). Zostają dla starszych ekranów.
    zlecenia_wykonane: { nazwa: 'Zadania wykonane',
      tekst: 'Zadania od kierownika zlecone w okresie: ile dział wykonał (wykonane i już zamknięte) ze wszystkich zleconych. Zaplanowane liczą się od chwili, gdy serwer je zlecił.' },
    zlecenia_w_terminie: { nazwa: 'Zadania w terminie',
      tekst: 'Z zadań zleconych w okresie, które mają termin: procent wykonanych do terminu. Po terminie = wykonane po terminie, niezrobione po minionym terminie i przepadłe z końcem zmiany. Otwarte przed terminem, odwołane i „Dział nie może wykonać” się nie liczą.' },
    przestoj_linie: { nazwa: 'Przestój na linię',
      tekst: 'Przestój każdej linii w okresie (tak jak „Przestój łącznie”), liczba awarii i zatrzymań zgłoszonych w okresie oraz MTTR linii. Pasek — względem linii z najdłuższym przestojem (w pełnych minutach).' },
    przestoj_maszyny: { nazwa: 'Przestój na maszynę',
      tekst: 'Przestój każdej maszyny, która miała w okresie awarię albo przestój (od zgłoszenia do potwierdzenia przez lidera, przycięty do okresu; nakładające się awarie jednej maszyny liczą się raz), liczba awarii i zatrzymań oraz MTTR maszyny. Pasek — względem maszyny z najdłuższym przestojem (w pełnych minutach).' },
    // P02 (audyt 10.12): koło z PEŁNEJ listy wad — cztery największe osobno, „Inne” to naprawdę reszta, w środku suma wszystkich.
    wady: { nazwa: 'Wady w próbach',
      tekst: 'Wszystkie wady z prób rozpoczętych w okresie (katalog wad Kontroli Jakości), w sztukach. Cztery największe osobno, pozostałe razem jako „Inne” (rozwiń listę pod kołem); w środku koła — suma sztuk wszystkich wad. Procent — udział w tej sumie; wada bez ilości liczy się jako 1 szt.' },
    terminowosc_dzialy: { nazwa: 'Zadania w terminie — działy',
      tekst: 'Zadania w terminie (jak w kafelku) osobno dla każdego działu, a niżej dla osób wskazanych w zadaniu. Zielony pasek od 80 %.' },
    // Właściciel 2026-12-10: jedna nazwa i jedna reguła „Zadania w terminie” (wskaźnik premiowy kadry) — zakład, działy, osoby, CSV.
    wyniki_terminowosc: { nazwa: 'Zadania w terminie',
      tekst: 'Z zadań, których TERMIN wypada w wybranym okresie: procent wykonanych do terminu. Po terminie = wykonane po terminie, niezrobione po minionym terminie, przepadłe i zamknięte z niewykonanymi pozycjami. Nie liczą się: zadania bez terminu, otwarte przed terminem, „Dział nie może wykonać” i przepadłe z braku łączności. Zadanie rozdzielone liczy się jako całość. Ta sama liczba w zakładzie, działach, osobach i w pliku „Do Excela”.' },
    wyniki_wykonane: { nazwa: 'Zrobione',
      tekst: 'Zadania zrobione w całości ÷ zadania z terminem w okresie (dział albo osoba; bez terminu — zlecone w okresie). Zadanie rozdzielone liczy się jako całość u tego, kto je rozdzielał, i w dziale; wykonawcy jego części nie mają go w swoich wynikach. Zadanie z terminem w dniu urlopu osoby liczy się działowi, nie jej. Zielona liczba od 80 %; czerwona tylko, gdy są zadania niezrobione (po terminie) — zadania w toku przed terminem jej nie barwią.' },
    wyniki_po_terminie: { nazwa: 'Po terminie',
      tekst: 'Zadania zrobione w całości, ale po terminie. Obniżają terminowość.' },
    wyniki_niewykonane: { nazwa: 'Niezrobione',
      tekst: 'Zadania nie zrobione: przepadłe z końcem zmiany, „Dział nie może wykonać”, zamknięte z niewykonanymi pozycjami i otwarte po minionym terminie. Oprócz „nie może wykonać” obniżają terminowość.' },
    wyniki_w_toku: { nazwa: 'W toku',
      tekst: 'Zadania z terminem w okresie, które jeszcze trwają i mają przed sobą termin (albo nie mają terminu).' },
    wyniki_srednio: { nazwa: 'Średnio dziennie',
      tekst: 'Zadania z terminem już minionym w okresie ÷ liczba dni. Dni robocze liczymy wg planu zmian zakładu (do dziś); bez planu — dni, w których były takie zadania. Zadanie bez terminu liczy się w dniu, w którym je zlecono.' },
    wyniki_miesiac: { nazwa: 'W tym miesiącu',
      tekst: 'Wszystkie zadania z terminem w bieżącym miesiącu kalendarzowym — niezależnie od wybranego okresu.' },
    wyniki_wziete: { nazwa: 'Wzięte bez przypisania',
      tekst: 'Zadania dla działu bez wskazanej osoby, które ta osoba zrobiła (albo, w starszych zadaniach, wzięła na siebie „Przyjmuję”).' },
    wyniki_odrzucone: { nazwa: 'Zwrócone',
      tekst: 'Stan na dziś: zadania ze śladem zwrotu („Zwróć” kierownika albo Menedżera). Zadanie zwrócone kilka razy liczy się raz, a po zwrocie należy do osoby, która pracuje nad nim teraz. Pod spodem pozycje zadań cyklicznych zwrócone osobno.' },
    // Decyzja właściciela 10.12 — „Moje wyniki” pracownika (GK Produkcja, GK Magazyn, UR, KJ): kafelek na pierwszym ekranie i porównanie z działem.
    wyniki_moje: { nazwa: 'Moje zadania w terminie',
      tekst: 'Twoje „Zadania w terminie” w bieżącym miesiącu — ta sama reguła co na ekranie Wyniki (zadania z TERMINEM w miesiącu, procent wykonanych do terminu). Dotknij, żeby zobaczyć Moje wyniki: kafelki, listę zadań i średnią działu. Widzisz tylko swoje wyniki.' },
    wyniki_dzial: { nazwa: 'Średnia działu',
      tekst: '„Zadania w terminie” całego Twojego działu w wybranym okresie — liczy serwer tą samą regułą co Panel → Wyniki. Sam procent: bez nazwisk i bez wyników innych osób.' },
    plan_przegladow: { nazwa: 'Plan przeglądów',
      tekst: 'Przeglądy z terminem w okresie: zrobione w terminie ÷ rozliczone (zrobione w terminie i po terminie, opóźnione — termin minął, a nie zrobione — i usunięte z planu po terminie). Przeglądy z przyszłym terminem się nie liczą.' },

    // Pulpity (właściciel 2026-12-07: „i” przy każdym kafelku, także na Pulpitach). Stan na teraz, bez okresu. Kolor liczby: czerwony = trzeba
    // działać teraz, bursztyn = robota w toku albo zbliża się termin, zwykła = ile czegoś jest (słownik kolorów GK, STYL-GK).
    pulpit_czeka: { nazwa: 'Czeka na Ciebie',          // P11 (audyt 10.12): ta sama nazwa co sekcja, do której prowadzi kafelek
      tekst: 'Zgłoszenia, narzędzia i BHP, przy których masz przyciski decyzji, oraz zadania od Prezesa do wykonania przez Ciebie — te same wiersze co w „Czeka na Ciebie”. Czerwona liczba, gdy któreś jest oznaczone „Pilne”.' },
    pulpit_stoi: { nazwa: 'Stoi linii',
      tekst: 'Linie, na których trwa teraz awaria z priorytetem zatrzymującym linię. Kilka zatrzymanych maszyn na jednej linii liczy się jako jedna linia. Linia przestaje się liczyć, gdy lider potwierdzi, że ruszyła.' },
    pulpit_stoi_maszyny: { nazwa: 'Maszyna stoi',
      tekst: 'Maszyny, na których trwa teraz awaria z priorytetem „Maszyna stoi”. Każda maszyna liczy się raz. Przestaje się liczyć, gdy lider potwierdzi, że ruszyła.' },
    pulpit_awarie: { nazwa: 'Aktywne awarie',
      tekst: 'Awarie, które jeszcze trwają — od zgłoszenia do potwierdzenia przez lidera, że maszyna ruszyła. Odwołane się nie liczą. Czerwona liczba, gdy któraś zatrzymuje linię albo maszynę; inaczej bursztynowa.' },
    pulpit_obchody: { nazwa: 'Opóźnione zadania cykliczne',
      tekst: 'Karty w sekcji „Aktualna zmiana” (według filtrów Pulpitu), które są czerwone: zadanie cykliczne bieżącej zmiany ma pozycję po terminie (nie zrobioną i nie pominiętą).' },
    pulpit_zlecenia: { nazwa: 'Zadania',
      tekst: 'Zadania w toku (nowe, przyjęte, rozdzielone) i oddane do odbioru — według filtrów Pulpitu (dział, osoba, „tylko spóźnione”). Zadanie rozdzielone liczy się raz. Dopisek — ile czeka na odbiór.' },
    pulpit_po_terminie: { nazwa: 'Zadania po terminie',
      tekst: 'Zadania z tej samej listy co kafelek „Zadania”, których termin już minął, a nie są zrobione. Klik — Zadania → W toku (spóźnione na górze).' },
    pulpit_bez_raportu: { nazwa: 'Zmiany bez raportu',
      tekst: 'Zakończone zmiany z ostatnich dwóch dób, które lider otworzył, a nie wysłał raportu zmiany. Klik — Raporty.' },
    pulpit_urzadzenia: { nazwa: 'Urządzenia z niewysłanymi zapisami',
      tekst: 'Telefony, które meldują zapisy czekające na wysłanie do serwera (np. osoba się nie loguje). Dopisek — ile zapisów razem. Klik pokazuje, które to urządzenia i czyje zapisy.' },
    zlecenia_do_wykonania: { nazwa: 'Zadania do wykonania',
      tekst: 'Zadania dla Twojego działu, które czekają na zrobienie (nowe albo przyjęte, nie oddane) — ta sama liczba co plakietka przy „Zadania”.' },
    ur_awarie_nowe: { nazwa: 'Awarie do przyjęcia',
      tekst: 'Awarie zgłoszone, których nikt z Utrzymania Ruchu jeszcze nie przyjął (status „Zgłoszona”). Trzeba je przyjąć teraz.' },
    ur_awarie: { nazwa: 'Awarie otwarte',
      tekst: 'Wszystkie trwające awarie — od zgłoszenia do potwierdzenia przez lidera, że maszyna ruszyła. Czerwona liczba, gdy któraś zatrzymuje linię albo maszynę; inaczej bursztynowa.' },
    ur_przeglady_po_terminie: { nazwa: 'Przeglądy po terminie',
      tekst: 'Przeglądy niezrobione, których termin (koniec dnia terminu) już minął.' },
    ur_przeglady_dzis: { nazwa: 'Przeglądy na dziś',
      tekst: 'Przeglądy z terminem na dziś i przeglądy już rozpoczęte („W trakcie”). Te po terminie liczą się w osobnym kafelku.' },
    kj_alerty: { nazwa: 'Aktywne alerty jakości',
      tekst: 'Alerty jakości, które jeszcze obowiązują: nie zamknięte i przed datą „ważny do”.' },
    kj_partie: { nazwa: 'Partie brakowe',
      tekst: 'Partie oznaczone jako brakowe, jeszcze nie rozliczone.' },
    kj_proby: { nazwa: 'Próby do zrobienia',
      tekst: 'Próby z planu próbkowania tej zmiany, których jeszcze nie zrobiono: plan minus zrobione.' },
    kj_reklamacje: { nazwa: 'Reklamacje otwarte',
      tekst: 'Reklamacje, które nie są jeszcze zamknięte.' },
    // Pareto wad (KJ) — za wybrany okres i filtry ekranu.
    pareto_proby: { nazwa: 'Próby',
      tekst: 'Próby (lidera i Kontroli Jakości, wg filtra „Źródło”) rozpoczęte w wybranym okresie, z wybranej linii, stanowiska i wyrobu.' },
    pareto_sprawdzone: { nazwa: 'Sprawdzone',
      tekst: 'Suma sprawdzonych sztuk z tych prób.' },
    pareto_braki: { nazwa: 'Braki',
      tekst: 'Suma braków z tych prób. Pod liczbą — procent braków w sprawdzonych sztukach.' },
    // Jedna próba KJ (ekran „Wynik” próby) — STYL-GK §1c: każdy kafelek z liczbą ma „i” (audyt 7/8.12).
    proba_sprawdzone: { nazwa: 'Sprawdzone',
      tekst: 'Ile sztuk sprawdzono w tej próbie.' },
    proba_zgodne: { nazwa: 'Zgodne',
      tekst: 'Sprawdzone minus braki — sztuki bez wady.' },
    proba_braki: { nazwa: 'Braki',
      tekst: 'Sztuki z wadą w tej próbie (suma wad). Pod liczbą — procent braków w sprawdzonych; czerwona liczba od progu partii brakowej.' },
    // KPI → Zakład (właściciel 19.12: „i” przy każdym kafelku części jak w Zakład i Awarie). Liczy serwer (panel/serwer/kpi_zakladu.py),
    // całe dni zakładu wybranego okresu. Zmieniasz regułę w kpi_zakladu.py — zmień tekst tutaj. Plan przeglądów, Próby i Braki — wyżej.
    kpiz_przeglady_po_terminie: { nazwa: 'Przeglądy po terminie',
      tekst: 'Przeglądy z terminem w okresie, zrobione już po terminie.' },
    kpiz_przeglady_opoznione: { nazwa: 'Przeglądy opóźnione teraz',
      tekst: 'Przeglądy z terminem w okresie, których termin minął, a nadal nie są zrobione.' },
    kpiz_przeglady_otwarte: { nazwa: 'Przeglądy otwarte',
      tekst: 'Przeglądy z terminem w okresie, które czekają na zrobienie, a ich termin jeszcze nie minął.' },
    kpiz_partie: { nazwa: 'Partie brakowe',
      tekst: 'Partie oznaczone w okresie: ile z nich nadal jest brakowych (nie rozliczonych) / ile oznaczono razem.' },
    kpiz_alerty: { nazwa: 'Alerty jakości',
      tekst: 'Alerty jakości wystawione w okresie. Pod liczbą — ile z nich jeszcze obowiązuje.' },
    kpiz_terminowosc: { nazwa: 'Zadania w terminie (dyscyplina)',
      tekst: 'Wszystkie zadania zakładu z terminem w okresie: procent zrobionych do terminu z ocenionych — ta sama ocena co kolumna „W terminie” w eksporcie Zadań.' },
    kpiz_przepadle: { nazwa: 'Przepadłe zadania',
      tekst: 'Zadania z terminem w okresie, które przepadły z końcem zmiany, bo nikt ich nie zrobił.' },
    kpiz_bez_raportu: { nazwa: 'Zmiany bez raportu',
      tekst: 'Zmiany z okresu, które lider otworzył, a nie wysłał raportu zmiany / wszystkie otwarte zmiany okresu. Zmiana, która jeszcze trwa, się nie liczy.' },
    kpiz_nie_moge: { nazwa: '„Nie mogę”',
      tekst: 'Ile razy w okresie ktoś nacisnął „Nie mogę” przy zadaniu (każde naciśnięcie osobno, jak w Raporty → „Nie mogę”). Niżej — powody.' },
    kpiz_zaladunki_termin: { nazwa: 'Załadunki w terminie',
      tekst: 'Zadania „Załaduj auto” z terminem w okresie: procent zrobionych do terminu z ocenionych. Pod liczbą — wszystkie załadunki okresu.' },
    kpiz_zaladunki_otwarte: { nazwa: 'Otwarte załadunki',
      tekst: 'Zadania „Załaduj auto” z terminem w okresie, które jeszcze nie są zrobione ani odwołane.' },
    kpiz_zaladunki_odwolane: { nazwa: 'Odwołane załadunki',
      tekst: 'Zadania „Załaduj auto” z terminem w okresie, odwołane (np. trasa zmieniona albo usunięta w GK Strefa Płyt).' },
    kpiz_wz_bez_zdjecia: { nazwa: 'WZ bez zdjęcia',
      tekst: 'Zrobione WZ z załadunków okresu, do których nie dodano ani zdjęcia, ani pliku WZ / wszystkie WZ okresu.' },
    kpiz_rcp_dni: { nazwa: 'Dni pracy',
      tekst: 'Dni pracy osób w RCP w okresie (osoba × dzień), bez Prezesa i kont ekranu.' },
    kpiz_rcp_niezatwierdzone: { nazwa: 'Niezatwierdzone dni',
      tekst: 'Dni pracy w RCP, których kierownik jeszcze nie zatwierdził. Dzień, w którym osoba jest jeszcze w pracy, się nie liczy.' },
    kpiz_rcp_spoznienia: { nazwa: 'Spóźnienia',
      tekst: 'Dni ze spóźnieniem względem początku zmiany. Pod liczbą — łączny czas spóźnień.' },
    kpiz_rcp_nadgodziny: { nazwa: 'Nadgodziny',
      tekst: 'Suma nadgodzin z okresu: 50 % (z RCP i wpisane ręcznie) i 100 %.' },
    kpiz_rcp_bez_wyjscia: { nazwa: 'Bez odbicia wyjścia',
      tekst: 'Zakończone dni z odbiciem wejścia, ale bez odbicia wyjścia.' },
    pareto_wady: { nazwa: 'Wady',
      tekst: 'Suma sztuk wszystkich wad z tych prób — z niej liczą się procenty na liście Pareto niżej.' },
  };

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Tekst do title: „MTTR (średnio) — Średni czas…”. Nieznany klucz — pusto (literówka nie pokaże „undefined”). */
  function title(klucz) {
    const d = DEFINICJE[klucz];
    return d ? `${d.nazwa} — ${d.tekst}` : '';
  }

  /* Przycisk „i” (mysz: title; telefon: dotknięcie → dymek z tekstem; czytnik ekranu: aria-label). */
  function przycisk(klucz) {
    const d = DEFINICJE[klucz];
    if (!d) return '';
    return `<button type="button" class="gk-i hala-info" data-info="${esc(klucz)}" aria-label="Jak liczymy: ${esc(d.nazwa)}" title="${esc(title(klucz))}" aria-expanded="false">i</button>`;
  }

  /* Jeden dymek na stronę (popover="auto": dotknięcie obok i Esc zamykają same; bez Popover API — zwykłe hidden). */
  let dymek = null, otwartyPrzycisk = null;
  function pokazDymek(b) {
    const d = DEFINICJE[b.dataset.info];
    if (!d || typeof document === 'undefined') return;
    if (!dymek) {
      dymek = document.createElement('div');
      dymek.className = 'hala-info-dymek';
      dymek.id = 'hala-info-dymek';
      dymek.setAttribute('role', 'tooltip');
      if ('popover' in dymek) {
        dymek.setAttribute('popover', 'auto');
        dymek.addEventListener('toggle', ev => { if (ev.newState === 'closed' && otwartyPrzycisk) { otwartyPrzycisk.setAttribute('aria-expanded', 'false'); otwartyPrzycisk = null; } });
      } else {
        dymek.hidden = true;
      }
      document.body.appendChild(dymek);
    }
    const ten = otwartyPrzycisk === b;
    zamknij();
    if (ten) return;                                  // drugie dotknięcie tego samego „i” — tylko zamyka
    dymek.innerHTML = `<b>${esc(d.nazwa)}</b><span>${esc(d.tekst)}</span>`;
    b.setAttribute('aria-expanded', 'true');
    b.setAttribute('aria-controls', dymek.id);
    otwartyPrzycisk = b;
    if (dymek.showPopover) dymek.showPopover(); else dymek.hidden = false;
    // Pod przyciskiem, w granicach ekranu (16 px marginesu); gdy pod spodem brak miejsca — nad nim.
    const r = b.getBoundingClientRect(), szer = Math.min(340, window.innerWidth - 32);
    dymek.style.width = `${szer}px`;
    const lewo = Math.max(16, Math.min(r.left + r.width / 2 - szer / 2, window.innerWidth - szer - 16));
    const wys = dymek.offsetHeight;
    const gora = r.bottom + 8 + wys > window.innerHeight - 8 ? Math.max(8, r.top - 8 - wys) : r.bottom + 8;
    dymek.style.left = `${Math.round(lewo)}px`;
    dymek.style.top = `${Math.round(gora)}px`;
  }
  function zamknij() {
    if (!dymek) return;
    if (dymek.hidePopover) { try { dymek.hidePopover(); } catch (e) { /* już zamknięty */ } } else dymek.hidden = true;
    if (otwartyPrzycisk) otwartyPrzycisk.setAttribute('aria-expanded', 'false');
    otwartyPrzycisk = null;
  }

  /* Dotknięcia „i” w kontenerze — raz na kontener (ekrany przerysowują treść, kontener zostaje). */
  function podlacz(el) {
    if (!el || el.dataset.halaInfo) return;
    el.dataset.halaInfo = '1';
    el.addEventListener('click', ev => {
      const b = ev.target.closest && ev.target.closest('.hala-info');
      if (!b || !el.contains(b)) return;
      ev.preventDefault();
      ev.stopPropagation();
      pokazDymek(b);
    });
    if (!podlacz.bezPopover && typeof document !== 'undefined') {
      podlacz.bezPopover = true;
      // Bez Popover API (stare przeglądarki): Esc i dotknięcie obok zamykają ręcznie.
      document.addEventListener('keydown', ev => { if (ev.key === 'Escape') zamknij(); });
      document.addEventListener('click', ev => { if (dymek && !dymek.showPopover && !dymek.contains(ev.target)) zamknij(); });
    }
  }

  // ------------------------------------------------------------ zakres dat

  const MAKS_DNI = 366;                 // jak zestawienia CSV i trasa huba /api/v1/panel/wskazniki
  const dwa = n => String(n).padStart(2, '0');
  const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
  /* RRRR-MM-DD → DD.MM.RRRR (daty w podpisach po polsku). */
  function dataPl(tekst) {
    const m = RE_DATA.exec(tekst || '');
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(tekst || '');
  }
  /* Dzień kalendarza (bez strefy) → liczba dni od epoki — do liczenia długości zakresu niezależnie od zmiany czasu. */
  const dzienNr = (r, m, d) => Math.round(Date.UTC(r, m - 1, d) / 86400000);

  /* Zakres dni zakładu od–do (oba włącznie) → okno [od, do) w ms: od północy „od” do północy dnia po „do” (czas zakładu,
     Europe/Warsaw — Hala.zLokalnego, nie strefa urządzenia). Błędy po polsku, z instrukcją. */
  function zakres(od, do_) {
    const a = RE_DATA.exec(od || ''), b = RE_DATA.exec(do_ || '');
    if (!a || !b) return { blad: 'Wybierz obie daty: „od” i „do”.' };
    const [ra, ma, da] = a.slice(1).map(Number), [rb, mb, db] = b.slice(1).map(Number);
    const na = dzienNr(ra, ma, da), nb = dzienNr(rb, mb, db);
    const prawdziwa = (r, m, d) => { const x = new Date(Date.UTC(r, m - 1, d)); return x.getUTCFullYear() === r && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
    if (!prawdziwa(ra, ma, da) || !prawdziwa(rb, mb, db) || ra < 2000 || rb > 2100) return { blad: 'Nieprawidłowa data — wybierz dzień z kalendarza (lata 2000–2100).' };
    if (na > nb) return { blad: `Data „od” (${dataPl(od)}) jest po dacie „do” (${dataPl(do_)}) — zamień je miejscami.` };
    const dni = nb - na + 1;
    if (dni > MAKS_DNI) return { blad: `Najwyżej ${MAKS_DNI} dni naraz (wybrano ${dni}) — skróć zakres.` };
    const H = global.Hala;
    const nast = new Date(Date.UTC(rb, mb - 1, db + 1));
    return { od: H.zLokalnego(ra, ma, da, 0, 0), do: H.zLokalnego(nast.getUTCFullYear(), nast.getUTCMonth() + 1, nast.getUTCDate(), 0, 0),
             dni, odData: od, doData: do_, opis: od === do_ ? dataPl(od) : `${dataPl(od)} – ${dataPl(do_)}` };
  }

  /* Dzień zakładu (RRRR-MM-DD) chwili ms. */
  function dzien(ms) {
    const l = global.Hala.lokalny(ms);
    return `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}`;
  }
  /* Domyślny zakres: ostatnie 7 dni z dziś włącznie. */
  function domyslnyZakres(teraz) {
    const l = global.Hala.lokalny(teraz);
    const p = new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien - 6));
    return { od: `${p.getUTCFullYear()}-${dwa(p.getUTCMonth() + 1)}-${dwa(p.getUTCDate())}`, do: dzien(teraz) };
  }

  /* Ostatnio wybrany zakres — tylko z dziś (dzień zakładu zapisany obok): jutro wybór zaczyna się od nowa (prośba
     właściciela 2026-10-08: „pamiętaj w sesji, nie między dniami”). Klucz `hala.<aplikacja>.zakres` w localStorage — na
     Pages jedno źródło dzielą wszystkie programy GK, więc tylko klucze `hala.*` (KONTRAKT §9, t_dostep.py → WspolneZrodlo).
     Bez pamięci przeglądarki (tryb prywatny) — domyślny zakres. */
  function pamiecZakresu(aplikacja, teraz) {     // teraz: funkcja → ms (hala.teraz)
    const ap = String(aplikacja || 'app').replace(/[^a-z]/g, '');
    return {
      czytaj() {
        try {
          const z = JSON.parse(global.localStorage.getItem('hala.' + ap + '.zakres') || 'null');
          if (z && z.dzien === dzien(teraz()) && RE_DATA.test(z.od) && RE_DATA.test(z.do)) return { od: z.od, do: z.do, wybrany: !!z.wybrany };
        } catch (e) { /* zepsuty wpis albo brak pamięci — jak brak */ }
        return Object.assign(domyslnyZakres(teraz()), { wybrany: false });
      },
      zapisz(z) {
        try {
          global.localStorage.setItem('hala.' + ap + '.zakres', JSON.stringify({ od: z.od, do: z.do, wybrany: !!z.wybrany, dzien: dzien(teraz()) }));
        } catch (e) { /* bez pamięci też działa */ }
      },
    };
  }

  /* Pasek „od … do … Pokaż” (formularz; wartości RRRR-MM-DD, podpis z datami po polsku rysuje ekran). */
  function poleZakresu(z, blad) {
    return `<form class="hala-zakres" novalidate aria-label="Zakres dat">
      <label>od <input type="date" name="od" value="${esc(z.od)}" required></label>
      <label>do <input type="date" name="do" value="${esc(z.do)}" required></label>
      <button type="submit" class="glowny">Pokaż</button>
      ${blad ? `<p class="blad" role="alert">${esc(blad)}</p>` : ''}
    </form>`;
  }

  /* Czas wskaźnika do pokazania (P25, audyt 10.12): „—” bez wartości, „< 1 min”, gdy było, ale krócej niż minuta (MTTR 20 s pokazywał
     „0 min” i wyglądał jak brak danych), dalej jak wszędzie (Hala.formatCzasu). Dokładnie 0 (np. przestój bez awarii) zostaje „0 min”. */
  function czas(ms) {
    if (ms === null || ms === undefined || typeof ms !== 'number' || isNaN(ms)) return '—';
    if (ms > 0 && ms < 60000) return '< 1 min';
    return global.Hala.formatCzasu(ms);
  }

  global.HalaMiary = { DEFINICJE, title, przycisk, podlacz, zamknij, zakres, dataPl, dzien, domyslnyZakres, pamiecZakresu, poleZakresu, MAKS_DNI, czas };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaMiary;
})(typeof window !== 'undefined' ? window : globalThis);
