/* GK Produkcja — powłoka (spec W5 „jedna aplikacja”, właściciel 2026-12-17).

   Jedna ikona i nazwa „GK Produkcja” dla Panelu GK, Produkcji, Utrzymania Ruchu i Kontroli Jakości. Istniejące aplikacje NIE są
   przerabiane: każda działa jak dziś w ramce (iframe, to samo źródło) — własny Hala.utworz, baza hala-<moduł>, worker /<moduł>/sw.js,
   kolejka offline i push. Powłoka tylko:
     - ustala moduły osoby po rolach (modulyRol) i moduł główny (modulGlowny);
     - osoba z jednym modułem → tryb bezpośredni (index.html bez ramek, klucz hala.<E>.powloka = {"sam":true}) albo jedna ramka;
     - osoba z kilkoma → menu powłoki: pozycje czytane z menu modułów (scalMenu, bez duplikatów), dolny pasek telefonu (podzialTelefon);
     - jedno logowanie: moduł, w którym osoba się zalogowała, woła poZalogowaniu; powłoka loguje tę osobę w pozostałych modułach.
       Hasło jest TYLKO w zmiennej (najwyżej 30 s) — nigdy w localStorage/sessionStorage/IndexedDB ani w logach;
     - wylogowanie w powłoce albo w module (sesja z powod:'wyloguj') wylogowuje wszystkie moduły — kolejki zapisów zostają.
   Umowa z hala.js/konto.js (agent C): Hala.wPowloce(), parent.GKPowloka.zglosModul(app, hala, okno) na końcu Hala.utworz,
   parent.GKPowloka.poZalogowaniu({identyfikator, haslo, pracownik, aplikacja}), h.wyloguj emituje 'sesja' z powod:'wyloguj'.
   Żywa produkcja: powłoka nie kasuje żadnych danych (bez unregister, caches.delete, localStorage.clear, indexedDB.open).
   Czyste funkcje (testy: wspolne/testy/powloka-testy.js): modulyRol, modulGlowny, scalMenu, podzialTelefon, modulZKotwicy, decyzjaStartu, decyzja. */
(function (global) {
  'use strict';

  const MODULY = ['lider', 'ur', 'kj', 'panel'];             // kolejność grupy produkcja (stale.grupy_aplikacji.produkcja.kolejnosc)
  const KOLEJNOSC_GRUP = ['panel', 'ur', 'kj', 'lider'];     // kolejność grup w menu powłoki (po module głównym)
  const NAGLOWKI = { lider: 'Produkcja', ur: 'Utrzymanie Ruchu', kj: 'Kontrola Jakości', panel: 'Zakład' };
  const DZIALY = { lider: 'Produkcji', ur: 'Utrzymania Ruchu', kj: 'Kontroli Jakości', panel: 'Zakładu' };
  /* Bez kontraktu (pierwszy start bez sieci) — role wejść jak aplikacje.<app>.role w zdarzenia.json 1.54.0 (Prezes we wszystkich czterech;
     w Produkcji, UR i KJ tylko podgląd — Hala.podgladPrezesa, hub: podglad_prezesa). */
  const ROLE_MODULOW = {
    lider: ['lider', 'mistrz', 'brygadzista_sp', 'kierownik', 'admin', 'kierownik_mag', 'pracownik_mag', 'prezes'],
    ur: ['mechanik', 'kierownik_ur', 'kierownik', 'admin', 'prezes'],
    kj: ['kontroler', 'kierownik_kj', 'kierownik', 'admin', 'prezes'],
    panel: ['kierownik', 'kierownik_ur', 'kierownik_kj', 'admin', 'ekran', 'kierownik_mag', 'prezes'],
  };
  /* W modułach niegłównych tych pozycji nie powtarzamy: Zadania (wspólna lista), Więcej, Ustawienia (Panel → administracja).
     Właściciel 19.12 (KPI zastępuje Statystyki): jedno KPI na osobę — to z modułu głównego (u kierownictwa KPI Zakładu z zakładkami
     Zakład · Ludzie · Raporty · Eksport); „KPI” grup UR, KJ i Produkcji ani dawne Statystyki UR (kpi) już się nie powtarzają. */
  const POMIJANE_W_NIEGLOWNYCH = ['zlecenia', 'wiecej', 'administracja', 'wyniki', 'kpi'];
  /* Właściciel 19.12 (noc): „nie chcę widzieć zakładek wszystkich… a potem jeszcze Kontrolę Jakości, Utrzymanie Ruchu… To jest błąd”.
     Każdy, kto ma kilka modułów, ma JEDNO płaskie menu: bez nagłówków działów i bez drugiego Pulpitu z każdego modułu (Pulpit UR/KJ,
     Pulpit Produkcji, Pulpit Zakładu w grupie) — zostaje Pulpit modułu głównego. Ustawienia jedne — z modułu głównego (bez ustawień działów). */
  const PULPITY = ['na-zywo', 'pulpit', 'zmiana'];
  /* Kolejność płaskiego menu na komputerze (właściciel: Pulpit, Zadania, Awarie, Przeglądy, Alerty KJ, KPI, RCP, Kamery, …, Ustawienia).
     Reszta w kolejności modułów; Ustawienia i ekran Więcej modułu głównego na końcu. */
  const KOLEJNOSC_PLASKA = ['na-zywo', 'pulpit', 'zmiana', 'zlecenia', 'awarie', 'awaria', 'przeglady', 'alerty', 'wyniki', 'kpi', 'rcp', 'kamery'];
  const NA_KONCU = ['administracja', 'wiecej'];
  const LIMIT_HASLA_MS = 30000;
  const LIMIT_MODULU_MS = 15000;
  /* STYL-GK §8 (właściciel 21.12, „wszędzie jak w Strefie Płyt”): Pulpit + 3 ekrany + „Więcej” — 5 + Więcej z 19.12 ucinało plakietkę
     przy „Więcej” na telefonie. Działy: Pulpit, Zadania, Awarie, rzecz działu (KPI w „Więcej”, w modułach `.w-wiecej`). */
  const NA_PASKU = 4;
  /* 21.12 (właściciel): kierownictwo (moduł główny Zakład — Menedżer, Prezes, Kierownik zakładu) ma Awarie na Pulpicie, więc „Awarie”
     (i „Zgłoś awarię” Zakładu) są w „Więcej”. Pasek telefonu (właściciel 21.12, wieczór): Pulpit, Zadania, KPI, Kamery + „Więcej”; RCP na górze
     arkusza „Więcej”, pod „Kody QR aplikacji”. Na komputerze w menu bocznym tylko MENU_KADRY, reszta ekranów pod rozwijanym „Więcej”, pod kreską Ustawienia. */
  const NA_PASKU_KADRY = 4;
  const MENU_KADRY = ['na-zywo', 'pulpit', 'zmiana', 'zlecenia', 'wyniki', 'kpi', 'rcp', 'kamery'];

  // ------------------------------------------------------------------ czyste funkcje

  function modulGlowny(role, moduly) {
    const r = [].concat(role || []);
    const lista = moduly && moduly.length ? moduly : MODULY.filter(m => ROLE_MODULOW[m].some(x => r.includes(x)));
    const kandydaci = [];
    if (['kierownik', 'admin', 'prezes', 'ekran'].some(x => r.includes(x))) kandydaci.push('panel');
    if (r.includes('kierownik_ur')) kandydaci.push('ur');
    if (r.includes('kierownik_kj')) kandydaci.push('kj');
    if (r.includes('kierownik_mag')) kandydaci.push('lider');
    const k = kandydaci.find(m => lista.includes(m));
    if (k) return k;
    return MODULY.find(m => lista.includes(m)) || null;
  }

  /* Moduły osoby: wejścia grupy produkcja, w których ma rolę (kontrakt aplikacje.<app>.role; bez kontraktu ROLE_MODULOW).
     Główny pierwszy, potem panel, ur, kj, lider. Pusta lista — osoba bez ról produkcji. */
  function modulyRol(role, kontrakt) {
    const r = [].concat(role || []);
    const apl = (kontrakt && kontrakt.aplikacje) || {};
    const zKontraktu = MODULY.every(m => apl[m] && Array.isArray(apl[m].role));
    const lista = MODULY.filter(m => ((zKontraktu ? apl[m].role : ROLE_MODULOW[m]) || []).some(x => r.includes(x)));
    if (!lista.length) return [];
    const g = modulGlowny(r, lista);
    return [g].concat(KOLEJNOSC_GRUP.filter(m => m !== g && lista.includes(m)));
  }

  /* Tryb po ustaleniu modułów osoby wchodzącej przez wejście E:
     'bezposredni' — tylko E (index.html bez powłoki), 'jedna' — jeden inny moduł w ramce na cały ekran, 'menu' — kilka modułów. */
  function decyzja(moduly, E) {
    const m = (moduly || []).filter(x => MODULY.includes(x));
    if (!m.length) return { tryb: 'jedna', moduly: [E], glowny: E };
    if (m.length === 1) return { tryb: m[0] === E ? 'bezposredni' : 'jedna', moduly: m, glowny: m[0] };
    return { tryb: 'menu', moduly: m, glowny: m[0] };
  }

  /* Start powłoki z pamięci telefonu (hala.<E>.powloka): zapamiętane moduły → od razu ich układ; brak — 'czekaj' (ramka E, logowanie
     albo odtworzenie sesji, decyzja po 'start'/'sesja'). Zapamiętane [E] w powłoce znaczy, że strażnik wpuścił nas mimo to — czekamy. */
  function decyzjaStartu(zapis, E) {
    const z = zapis && typeof zapis === 'object' ? zapis : {};
    const m = Array.isArray(z.moduly) ? z.moduly.filter(x => MODULY.includes(x)) : [];
    if (!m.length || (m.length === 1 && m[0] === E)) return { tryb: 'czekaj', moduly: [E], glowny: E };
    return decyzja(m, E);
  }

  /* Pozycje menu bez duplikatów. pozycje: { <moduł>: [{ klucz, podpis, … }] } z DOM modułów. Wynik: grupy w kolejności — główny
     (bez nagłówka), potem panel, ur, kj, lider z nagłówkami. W niegłównych bez Zadań, Więcej i Ustawień; Awarie Produkcji i Awarie KJ
     (19.12) odpadają, gdy osoba ma Utrzymanie Ruchu (ta sama lista awarii). Puste grupy znikają.
     D4 (właściciel 18.12): „Zgłoś awarię” Zakładu (panel:awaria) odpada, gdy w menu są „Awarie” UR — zgłoszenie jest przyciskiem
     „+ Zgłoś awarię” na tej liście (ur/web/awarie.js → GKPowloka.akcja('panel', 'awaria'), to samo okno Panelu). */
  function scalMenu(moduly, pozycje, glowny) {
    const lista = (moduly || []).filter(m => MODULY.includes(m));
    const g = glowny && lista.includes(glowny) ? glowny : lista[0];
    if (!g) return [];
    const maUr = lista.includes('ur');
    const maAwarieUr = maUr && ((pozycje && pozycje.ur) || []).some(p => p && p.klucz === 'awarie');
    /* Audyt końcowy 18.12 (D4 dalej): „Awarie” Produkcji (Lider Magazynu, Lider Produkcji) mają na górze własny czerwony „Zgłoś awarię” —
       wtedy pozycja Zakładu byłaby drugim wejściem do tej samej czynności. */
    const maAwarieProdukcji = lista.includes('lider') && !maUr && ((pozycje && pozycje.lider) || []).some(p => p && p.klucz === 'awarie');
    const bezZgloszeniaZakladu = maAwarieUr || maAwarieProdukcji;
    /* 21.12 (właściciel): „Jakość” w menu kierownictwa ma prowadzić do Kontroli Jakości (Alerty, Reklamacje), nie na ekran Jakości lidera
       (próby i BHP linii). Kto ma moduł KJ, ma już te pozycje z KJ — „Jakość” Produkcji w grupie odpada (Lider Produkcji, gdzie lider jest
       głównym modułem, zachowuje swój ekran). */
    const maKj = lista.includes('kj');
    return [g].concat(KOLEJNOSC_GRUP.filter(m => m !== g && lista.includes(m))).map(m => ({
      modul: m,
      naglowek: null,                                                     // płaskie menu (właściciel 19.12 noc) — bez nagłówków działów
      pozycje: ((pozycje && pozycje[m]) || []).filter(p => p && !(m === 'panel' && p.klucz === 'awaria' && bezZgloszeniaZakladu) && (m === g
        || !(POMIJANE_W_NIEGLOWNYCH.includes(p.klucz) || PULPITY.includes(p.klucz) || ((m === 'lider' || m === 'kj') && p.klucz === 'awarie' && maUr) || (m === 'lider' && p.klucz === 'jakosc' && maKj)))),
    })).filter(gr => gr.pozycje.length);
  }

  /* Płaskie menu komputera: wszystkie pozycje grup w kolejności KOLEJNOSC_PLASKA, potem reszta (kolejność grup), na końcu Ustawienia
     i ekran Więcej modułu głównego. Pozycje zachowują swój moduł (klik otwiera właściwy moduł). */
  function plaskieMenu(grupy) {
    const wszystkie = (grupy || []).flatMap((g, gi) => g.pozycje.map((p, pi) => ({ p, gi, pi, glowny: gi === 0 })));
    const waga = x => {
      if (x.glowny && NA_KONCU.includes(x.p.klucz)) return 1000 + NA_KONCU.indexOf(x.p.klucz);
      const i = KOLEJNOSC_PLASKA.indexOf(x.p.klucz);
      return i >= 0 ? i : 100 + x.gi * 50 + x.pi;
    };
    return wszystkie.map(x => Object.assign(x, { w: waga(x) })).sort((a, b) => a.w - b.w || a.gi - b.gi || a.pi - b.pi)
      .map(x => ({ p: x.p, glowny: x.glowny }));
  }

  /* Telefon: dolny pasek = pozycje modułu głównego bez .w-wiecej (najwyżej 4) + „Więcej” powłoki. W „Więcej”: reszta głównego
     razem z jego ekranem Więcej (Ustawienia, Instrukcja…) podpisanym „Pozostałe — <moduł>”, potem grupy pozostałych modułów.
     Przegląd W6 (18.12): ekran Więcej głównego stał na końcu bez nagłówka — u Lidera UR wyglądał jak „Więcej” grupy „Zakład”
     („Więcej” w „Więcej”). Klucz zostaje 'wiecej' (nawigacja data-powloka bez zmian), zmienia się tylko podpis i ikona. */
  /* Ekran Więcej modułu głównego pod podpisem „Pozostałe — <moduł>” (telefon: arkusz „Więcej”; komputer: menu po lewej — audyt 0529:
     u Lidera UR, Kierownika KJ i Lidera Magazynu „Więcej” stało tuż nad nagłówkiem „Zakład”, a Ustawienia były tylko pod nim). */
  function pozostaleModulu(p, modul) {
    const podpis = 'Pozostałe — ' + (NAGLOWKI[modul] || modul);
    return Object.assign({}, p, { podpis, krotki: podpis, ikona: 'lista' });
  }

  /* Właściciel 19.12: pasek ma mieć 3–4 ekrany + „Więcej” w każdej roli. Kierownictwo (Prezes, Menedżer, Kierownik zakładu — moduł główny
     Zakład) miało tylko Pulpit i Zadania (Zgłoś awarię Zakładu odpada przy Awariach UR, D4). Dopełniamy pasek w tej kolejności: Awarie
     (z UR, a bez UR — z Produkcji), Statystyki Zakładu; pozycja przechodzi z „Więcej” na pasek, nic się nie dubluje. */
  /* 19.12 (właściciel): 5 pozycji + Więcej, u każdego Pulpit, Zadania, Awarie, KPI i rzecz działu — u kierownictwa KPI = Statystyki
     Zakładu (wszyscy), piąta — Alerty Kontroli Jakości. Każda grupa to warianty: bierzemy pierwszy, który osoba ma (Awarie z UR albo
     z Produkcji — nigdy obie). */
  // 21.12 (właściciel, wieczór): kierownictwo — KPI, Kamery (RCP, Awarie i Alerty w „Więcej”).
  const DOPELNIENIE_PASKA = { panel: [[['panel', 'wyniki']], [['panel', 'kamery']]] };

  function podzialTelefon(grupy, max) {
    const gl = (grupy || [])[0];
    const n = max || (gl && gl.modul === 'panel' ? NA_PASKU_KADRY : NA_PASKU);
    const pasek = [], reszta = [];
    let wiecejModulu = null;
    for (const p of (gl ? gl.pozycje : [])) {
      if (p.klucz === 'wiecej') { wiecejModulu = p; continue; }
      // 21.12: u kierownictwa „Zgłoś awarię” Zakładu (gdy osoba nie ma Awarii UR) też w „Więcej”, jak Awarie.
      if (!p.wWiecej && pasek.length < n && !(gl.modul === 'panel' && p.klucz === 'awaria')) pasek.push(p); else reszta.push(p);
    }
    const pozostale = (grupy || []).slice(1).map(g => Object.assign({}, g, { pozycje: g.pozycje.slice() }));
    for (const warianty of (gl && DOPELNIENIE_PASKA[gl.modul]) || []) {
      if (pasek.length >= n) break;
      for (const [m, k] of warianty) {
        const zrodlo = m === gl.modul ? reszta : ((pozostale.find(g => g.modul === m) || {}).pozycje || []);
        const i = zrodlo.findIndex(p => p.klucz === k);
        if (i >= 0) { pasek.push(zrodlo.splice(i, 1)[0]); break; }
      }
    }
    if (wiecejModulu) reszta.push(pozostaleModulu(wiecejModulu, gl.modul));
    const wiecej = [];
    if (reszta.length) wiecej.push({ modul: gl.modul, naglowek: null, pozycje: reszta });
    for (const g of pozostale) if (g.pozycje.length) wiecej.push(g);
    return { pasek, wiecej };
  }

  /* Kotwica powłoki: '#ur/awaria/7' → moduł ur, '#awaria/7'. Bez przedrostka → moduł E (gdy osoba go ma), inaczej główny.
     Moduł spoza modułów osoby → główny z kotwicą bez zmian (nic nie otwieramy „na siłę”). */
  function modulZKotwicy(kotwica, moduly, E, glowny) {
    const lista = (moduly || []).filter(m => MODULY.includes(m));
    const g = glowny || lista[0] || E;
    let h = String(kotwica || '');
    const i = h.indexOf('#');
    h = i >= 0 ? h.slice(i + 1) : (h.includes('/') || h.includes('.') ? '' : h);
    const [pierwszy, ...dalej] = h.split('/');
    if (MODULY.includes(pierwszy)) {
      if (lista.includes(pierwszy)) return { modul: pierwszy, kotwica: dalej.length ? '#' + dalej.join('/') : '' };
      return { modul: g, kotwica: '' };
    }
    return { modul: lista.includes(E) ? E : g, kotwica: h ? '#' + h : '' };
  }

  /* Pozycja menu modułu z elementu jego <nav class="hala-menu">. Napis: część „komputer” (pełna), krótka z .tylko-telefon. */
  function klucz(el) {
    const d = el.dataset || {};
    return d.ekran || d.widok || String(el.id || '').replace(/^menu-/, '') || '';
  }

  const POZYCJE_MENU = '.hala-menu > a[data-ekran], .hala-menu > button[data-ekran], .hala-menu > button[data-widok], .hala-menu > button.menu-akcja';

  /* 21.12 (właściciel, poprawka po wydaniu: „Na pasku bocznym ustawienia zawsze na samym dole, jedynie nad Instrukcją i Wyloguj. Kody QR
     jako opcja na wierzchu w »Więcej«”) — u wszystkich ról: „Kody QR aplikacji” na samej górze, potem pokrewne ekrany obok siebie
     (Przeglądy i Przeglądy: plan; Próbkowanie, Próba, Reklamacje; RCP i Kamery), pozostałe w swojej kolejności, na dole Ustawienia,
     pod nimi tylko Instrukcja. Czysta funkcja: [{ podpis, … }] → ta sama lista w nowej kolejności. */
  const WAGI_WIECEJ = { 'Kody QR aplikacji': 0, 'Awarie': 3, 'Zgłoś awarię': 4, 'Alerty': 5, 'Przeglądy': 10, 'Przeglądy: plan': 11, 'Próbkowanie': 20, 'Próba': 21, 'Reklamacje': 22,
                        'RCP': 30, 'Kamery': 31, 'Ustawienia': 90, 'Instrukcja': 91 };
  /* rcpNaGorze (arkusz telefonu kierownictwa, właściciel 21.12 wieczór): RCP zaraz pod „Kody QR aplikacji” — zeszło z paska. Menu komputera
     bez zmian. */
  function ukladWiecej(lista, o) {
    const wagi = o && o.rcpNaGorze ? Object.assign({}, WAGI_WIECEJ, { RCP: 1 }) : WAGI_WIECEJ;
    const waga = (x, i) => (x.podpis in wagi ? wagi[x.podpis] * 1000 : 50000 + i);
    return (lista || []).filter(Boolean).map((x, i) => ({ x, w: waga(x, i) })).sort((a, b) => a.w - b.w).map(({ x }) => x);
  }

  /* Menu boczne na komputerze: pozycje dolnego paska telefonu na górze w swojej kolejności, pod nimi reszta w kolejności arkusza „Więcej”
     (ukladWiecej) — Ustawienia ostatnie, pod nimi w stopce tylko Instrukcja i Wyloguj. „Kody QR aplikacji” na komputerze nie ma w menu
     (właściciel 21.12) — są osobną pozycją Ustawień pod „Moje konto” (administracja.js). lista: [{ p, glowny }] z plaskieMenu; naPasku(p) → czy pozycja jest na pasku. */
  function kolejnoscMenuKomputera(lista, naPasku) {
    const l = (lista || []).filter(Boolean);
    const jest = typeof naPasku === 'function' ? naPasku : () => false;
    const reszta = ukladWiecej(l.filter(x => !jest(x.p)).map(x => ({ podpis: x.p.podpis, x }))).map(y => y.x);
    return l.filter(x => jest(x.p)).concat(reszta);
  }

  /* 21.12 (właściciel): menu boczne kierownictwa na komputerze — { glowne, wiecej, ustawienia }: główne ekrany (MENU_KADRY, kolejność
     plaskieMenu: Pulpit, Zadania, Awarie, KPI, RCP, Kamery), w rozwijanym „Więcej” reszta w kolejności arkusza telefonu (Alerty, Przeglądy,
     Przeglądy: plan, Próbkowanie, Próba, Reklamacje…), na dole Ustawienia (pod kreską; niżej w stopce Instrukcja i Wyloguj).
     lista: [{ p, glowny }] z plaskieMenu. Ekran Więcej modułu głównego (klucz 'wiecej') na komputerze jest schowany — pomijamy. */
  function menuKadry(lista) {
    const l = (lista || []).filter(x => x && x.p && !(x.glowny && x.p.klucz === 'wiecej'));
    const ust = x => x.glowny && x.p.klucz === 'administracja';
    const glowne = l.filter(x => !ust(x) && MENU_KADRY.includes(x.p.klucz));
    const wiecej = ukladWiecej(l.filter(x => !ust(x) && !MENU_KADRY.includes(x.p.klucz)).map(x => ({ podpis: x.p.podpis, x }))).map(y => y.x);
    return { glowne, wiecej, ustawienia: l.filter(ust) };
  }

  /* Plakietka zbiorcza (21.12, „żeby nie zginęła informacja”): suma liczb z plakietek pozycji schowanych w „Więcej” — ta sama plakietka
     co przy pozycjach paska. Pozycja z plakietką bez liczby → „!”. Brak — ''. */
  function sumaPlakietek(pozycje) {
    let suma = 0, inna = false;
    for (const p of pozycje || []) {
      const t = String((p && p.plakietka) || '').trim();
      if (!t) continue;
      const n = parseInt(t, 10);
      if (Number.isFinite(n) && String(n) === t.replace(/\+$/, '')) suma += n; else inna = true;
    }
    return suma > 0 ? (suma > 99 ? '99+' : String(suma)) : (inna ? '!' : '');
  }

  /* Przegląd spójności 22.12: okno modułu w ramce przyciemnia też menu powłoki (dolny pasek telefonu, menu boczne komputera) — jak w wejściu
     bezpośrednim, gdzie ::backdrop okna przykrywa menu modułu, bo leży w tym samym dokumencie. Zasłania: modalne <dialog> (showModal — UR,
     KJ, Zakład, okna hala.js: Powiadomienia, Moje konto, Zmień hasło) i własne okna z aria-modal (Produkcja: #okno, #blokada alertu jakości).
     Nie zasłania: powiększenie zdjęcia (przezroczyste tło — reszta ekranu też nie ciemnieje) i dialog otwarty bez showModal. */
  const SELEKTOR_ZASLONY = 'dialog[open], [aria-modal="true"]:not(dialog):not([hidden])';
  const BEZ_ZASLONY = '.hala-powiekszenie, .podglad-zdjecia';
  function modalny(el) {
    if (!el || String(el.tagName).toUpperCase() !== 'DIALOG') return true;
    try { return el.matches(':modal'); } catch (e) { return true; }   // przeglądarka bez :modal — otwarty dialog traktujemy jak modalny
  }
  function oknoZaslania(d) {
    if (!d || typeof d.querySelectorAll !== 'function') return false;
    for (const el of Array.from(d.querySelectorAll(SELEKTOR_ZASLONY))) {
      try { if (el.matches(BEZ_ZASLONY)) continue; } catch (e) { /* bez matches — liczymy */ }
      if (modalny(el)) return true;
    }
    return false;
  }

  const Czyste = { modulyRol, modulGlowny, decyzja, decyzjaStartu, scalMenu, plaskieMenu, podzialTelefon, pozostaleModulu, modulZKotwicy, klucz, ukladWiecej, kolejnoscMenuKomputera, menuKadry, sumaPlakietek, oknoZaslania,
    MODULY, KOLEJNOSC_GRUP, NAGLOWKI, POMIJANE_W_NIEGLOWNYCH, LIMIT_HASLA_MS, NA_PASKU };

  // Powłoka rusza tylko w powloka.html (<body class="gk-powloka">); w Node i na stronie testów zostają same czyste funkcje.
  if (typeof document === 'undefined' || typeof global.location === 'undefined' || !global.document.querySelector
      || !global.document.querySelector('body.gk-powloka')) {
    global.GKPowloka = Czyste;
    if (typeof module !== 'undefined' && module.exports) module.exports = Czyste;
    return;
  }

  // ------------------------------------------------------------------ powłoka w przeglądarce

  const doc = global.document;
  const E = (function () { const cz = global.location.pathname.split('/'); const e = cz[cz.length - 2]; return MODULY.includes(e) ? e : 'lider'; })();
  const KLUCZ = 'hala.' + E + '.powloka';

  const stan = {
    tryb: 'czekaj', moduly: [E], glowny: E, widoczny: null,
    osoba: null, kontrakt: null,
    moduly_: {},            // <moduł> → { ramka, hala, okno, gotowy: Promise, zglos: fn, obserwator }
    haslo: null, identyfikator: null, zegarHasla: null,
    rozsylam: false, wylogowuje: false, ustalam: null, wiecejOtwarte: false, wiecejKomputer: false, podpisMenu: '',
    zaslona: false,         // okno modułu w widocznej ramce zasłania menu powłoki (sprawdzZaslone)
  };

  function czytajZapis() {
    try { return JSON.parse(global.localStorage.getItem(KLUCZ) || '{}') || {}; } catch (e) { return {}; }
  }
  function zapisz(o) {
    try { global.localStorage.setItem(KLUCZ, JSON.stringify(o)); } catch (e) { /* brak pamięci — następny start ustali od nowa */ }
  }

  function komunikat(tekst, rodzaj) {
    const pudlo = doc.getElementById('komunikaty');
    if (!pudlo) return;
    const el = doc.createElement('div');
    el.className = 'komunikat' + (rodzaj ? ' ' + rodzaj : '');
    el.textContent = tekst;
    pudlo.appendChild(el);
    try { if (pudlo.showPopover && !pudlo.matches(':popover-open')) pudlo.showPopover(); } catch (e) { /* bez popover */ }
    setTimeout(() => { el.classList.add('znika'); setTimeout(() => el.remove(), 300); }, rodzaj === 'blad' ? 7000 : 4000);
  }

  function ikona(nazwa, rozmiar) {
    const s = doc.createElement('span');
    s.className = 'ikona';
    s.setAttribute('aria-hidden', 'true');
    if (global.GKIkony && nazwa) s.innerHTML = global.GKIkony.html(nazwa, rozmiar || 20);
    return s;
  }

  // ---------------------------------------------- hasło (tylko w zmiennej, najwyżej 30 s)

  function zapamietajHaslo(identyfikator, haslo) {
    stan.identyfikator = identyfikator || null;
    stan.haslo = haslo || null;
    clearTimeout(stan.zegarHasla);
    stan.zegarHasla = setTimeout(zapomnijHaslo, LIMIT_HASLA_MS);
  }
  function zapomnijHaslo() {
    stan.haslo = null; stan.identyfikator = null;
    clearTimeout(stan.zegarHasla); stan.zegarHasla = null;
  }

  // ---------------------------------------------- ramki modułów

  function adresModulu(m, w) { return '../' + m + '/index.html?w=' + w; }

  function zapewnijRamke(m) {
    let mod = stan.moduly_[m];
    if (mod && mod.ramka && mod.ramka.isConnected) return mod;
    mod = stan.moduly_[m] = { ramka: null, hala: null, okno: null, zglos: null };
    mod.gotowy = new Promise(ok => { mod.zglos = ok; });
    const r = doc.createElement('iframe');
    r.className = 'gk-powloka-ramka ukryta';
    r.dataset.modul = m;
    r.title = 'GK ' + (NAGLOWKI[m] || m);
    r.setAttribute('allow', 'camera; microphone; fullscreen; screen-wake-lock; clipboard-read; clipboard-write; geolocation; autoplay');
    r.setAttribute('aria-hidden', 'true');
    r.src = adresModulu(m, stan.tryb === 'menu' ? 'menu' : 'sam');
    mod.ramka = r;
    doc.getElementById('ramki').appendChild(r);
    return mod;
  }

  /* Czeka, aż moduł w ramce zgłosi się (zglosModul) — najwyżej 15 s. null = nie wstał (np. bez sieci i bez jego workera). */
  function czekajNaModul(m, limit) {
    const mod = zapewnijRamke(m);
    if (mod.hala) return Promise.resolve(mod);
    return Promise.race([mod.gotowy.then(() => mod), new Promise(ok => setTimeout(() => ok(null), limit || LIMIT_MODULU_MS))]);
  }

  async function usunRamke(m) {
    const mod = stan.moduly_[m];
    if (!mod) return;
    // Wylogowanie modułu kończy się w tle (wypisanie push, koniec sesji w hubie) — ramkę zamykamy dopiero po nim.
    try { if (mod.hala && typeof mod.hala.poWylogowaniu === 'function') await Promise.race([mod.hala.poWylogowaniu(), new Promise(ok => setTimeout(ok, 5000))]); } catch (e) { /* i tak zamykamy */ }
    if (stan.moduly_[m] !== mod) return;
    try { if (mod.obserwator) mod.obserwator.disconnect(); } catch (e) { /* ramka już zamknięta */ }
    try { if (mod.obserwatorOkien) mod.obserwatorOkien.disconnect(); } catch (e) { /* ramka już zamknięta */ }
    if (mod.ramka) mod.ramka.remove();
    if (stan.moduly_[m] === mod) delete stan.moduly_[m];
    sprawdzZaslone();
  }

  function trybMenuRamki(m, wlacz) {
    const mod = stan.moduly_[m];
    try {
      const d = mod && mod.ramka && mod.ramka.contentDocument;
      if (d && d.documentElement) d.documentElement.classList.toggle('gk-powloka-menu', !!wlacz);
    } catch (e) { /* ramka w trakcie wczytywania — klasę da strażnik z ?w=menu */ }
  }

  /* Audyt 0529: moduł w adresie i historii powłoki (tylko tryb menu). Moduł główny — adres bez kotwicy, inny — '#<moduł>' (ta sama kotwica
     powłoki, którą czyta modulZKotwicy: F5 wraca do tego modułu). 'krok' — nowy wpis (klik w menu: „Wstecz” wraca do poprzedniego
     modułu, a nie wychodzi z aplikacji), inaczej podmiana bieżącego. Stan wpisu: { gkModul } — po nim popstate i hashchange poznają
     nasze wpisy. Klucze localStorage bez zmian. */
  /* Audyt końcowy 18.12: F5 wracało na Pulpit modułu. Ekran ramki dopisujemy do kotwicy powłoki ('#ur/przeglady' — modulZKotwicy
     i kotwicaStartu już ją rozumieją): UR i KJ chodzą po kotwicach (#przeglady), Produkcja po Lider.stan.ekran (jej start czyta
     '#<ekran>' jak adres z powiadomienia). Zakład pamięta ekran sam (P29, sessionStorage), a jego kotwica to tylko chwilowy adres
     z powiadomienia (#zlecenia, #czeka…), który panel.js po obsłużeniu zdejmuje (obsluzAdres) — zwykle pusto; dopóki wisi (np. przed
     zalogowaniem), F5 zachowuje go jak u UR/KJ (recenzja 18.12: komentarz zgodny z kodem, działanie bez zmian). Bez nowych kluczy pamięci. */
  function ekranModulu(m) {
    const mod = stan.moduly_[m];
    try {
      const o = mod && mod.okno;
      if (!o) return '';
      const L = m === 'lider' ? o.Lider : null;
      if (L) return L.stan && typeof L.stan.ekran === 'string' ? L.stan.ekran : '';
      return String(o.location.hash || '').replace(/^#/, '');
    } catch (e) { return ''; }
  }

  function adresPowloki(m) {
    const ekran = ekranModulu(m);
    return global.location.pathname + global.location.search + (ekran ? '#' + m + '/' + ekran : m === stan.glowny ? '' : '#' + m);
  }
  /* Ekran w module się zmienił (kotwica ramki, menu modułu) — podmiana adresu bieżącego wpisu modułu, bez nowego wpisu historii. */
  function odswiezAdres() {
    const h = global.history;
    if (stan.tryb !== 'menu' || !stan.osoba || !stan.widoczny || !h || !h.state || h.state.gkModul !== stan.widoczny) return;
    const adres = adresPowloki(stan.widoczny);
    if (adres === global.location.pathname + global.location.search + global.location.hash) return;
    try { h.replaceState(h.state, '', adres); } catch (e) { /* stara przeglądarka */ }
  }

  function wpiszModulDoAdresu(m, krok) {
    if (stan.tryb !== 'menu' || !MODULY.includes(m)) return;
    const h = global.history;
    if (!h || typeof h.replaceState !== 'function') return;
    const adres = adresPowloki(m);
    const biezacy = (h.state && h.state.gkModul) || stan.glowny;       // wpis bez stanu = pierwszy wpis powłoki (moduł główny)
    try {
      if (krok && biezacy !== m) h.pushState({ gkModul: m }, '', adres);
      else h.replaceState({ gkModul: m }, '', adres);
    } catch (e) { /* stara przeglądarka — bez historii modułów */ }
  }

  function pokazModul(m, krok) {
    const mod = zapewnijRamke(m);
    const zmiana = stan.widoczny !== m;
    stan.widoczny = m;
    if (krok !== 'bez') wpiszModulDoAdresu(m, krok === 'krok' && zmiana);
    for (const [k, x] of Object.entries(stan.moduly_)) {
      if (!x.ramka) continue;
      const ten = k === m;
      x.ramka.classList.toggle('ukryta', !ten);
      if (ten) x.ramka.removeAttribute('aria-hidden'); else x.ramka.setAttribute('aria-hidden', 'true');
    }
    zamknijWiecej();
    if (!mod.hala && stan.tryb === 'menu' && global.navigator && global.navigator.onLine === false) {
      komunikat('Ekrany ' + (DZIALY[m] || m) + ' wczytają się po połączeniu', 'uwaga');
    }
    try { mod.ramka.contentWindow.focus(); } catch (e) { /* bez fokusu */ }
    sprawdzZaslone();
    zaplanujPrzelicz();
  }

  /* Zasłona menu powłoki (oknoZaslania wyżej). Powłoka obserwuje DOM widocznej ramki (to samo pochodzenie — jak obserwujMenu): otwarcie
     i zamknięcie okna (atrybuty open/hidden, dodanie i usunięcie okna) przelicza zasłonę od razu. Menu pod zasłoną jest `inert` — ani klik,
     ani Tab go nie dosięgnie. Esc w powłoce (fokus po kliknięciu w zasłonę) zamyka okno ramki tak jak Esc w ramce. */
  function ramkaWidoczna() {
    const mod = stan.moduly_[stan.widoczny];
    return mod && mod.ramka && mod.ramka.isConnected ? mod.ramka : null;
  }
  function sprawdzZaslone() {
    let z = false;
    try { const r = ramkaWidoczna(); z = !!(r && oknoZaslania(r.contentDocument)); } catch (e) { z = false; }
    if (z === !!stan.zaslona) return;
    stan.zaslona = z;
    doc.body.classList.toggle('gk-powloka-zaslonieta', z);
    for (const id of ['menu-powloki', 'pasek']) {
      const el = doc.getElementById(id);
      if (!el) continue;
      if (z) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    }
  }
  function obserwujOkna(m) {
    const mod = stan.moduly_[m];
    try {
      if (mod.obserwatorOkien) mod.obserwatorOkien.disconnect();
      const d = mod.ramka.contentDocument;
      const o = new mod.okno.MutationObserver(() => { if (m === stan.widoczny) sprawdzZaslone(); });
      o.observe(d.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'hidden'] });
      mod.obserwatorOkien = o;
    } catch (e) { /* ramka bez dokumentu */ }
    sprawdzZaslone();
  }
  function zamknijOknoRamki() {
    const r = ramkaWidoczna();
    try {
      const d = r && r.contentDocument, w = r && r.contentWindow;
      if (!d || !w) return;
      const dialogi = Array.from(d.querySelectorAll('dialog[open]')).filter(el => modalny(el) && !el.matches(BEZ_ZASLONY));
      const dlg = dialogi[dialogi.length - 1];
      // Jak Esc w oknie: zdarzenie „cancel” (moduł może je zatrzymać, np. niezapisany formularz), potem close() — zdarzenie „close” sprząta.
      if (dlg) { if (dlg.dispatchEvent(new w.Event('cancel', { cancelable: true }))) dlg.close(); return; }
      // Własne okna (Produkcja #okno) zamyka ich obsługa Esc na dokumencie ramki.
      d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    } catch (e) { /* ramka zamknięta */ }
    sprawdzZaslone();
  }
  function fokusDoRamki() {
    const r = ramkaWidoczna();
    try {
      r.contentWindow.focus();
      const d = r.contentDocument, okno = Array.from(d.querySelectorAll(SELEKTOR_ZASLONY)).pop();
      if (okno && typeof okno.focus === 'function' && !okno.contains(d.activeElement)) {
        if (!okno.hasAttribute('tabindex') && okno.tagName !== 'DIALOG') okno.setAttribute('tabindex', '-1');
        okno.focus();
      }
    } catch (e) { /* bez fokusu */ }
  }

  // ---------------------------------------------- zgłoszenie modułu (woła je hala.js na końcu Hala.utworz w ramce)

  function zglosModul(app, hala, okno) {
    if (!MODULY.includes(app) || !hala) return;
    const mod = stan.moduly_[app] || zapewnijRamke(app);
    if (!mod.ramka || mod.ramka.contentWindow !== okno) {
      // Zgłosiła się inna ramka niż nasza (np. stara po przeładowaniu) — bierzemy tę z oknem, które jest w powłoce.
      const r = Array.from(doc.querySelectorAll('iframe.gk-powloka-ramka')).find(x => x.contentWindow === okno);
      if (r) mod.ramka = r;
    }
    mod.hala = hala; mod.okno = okno;
    // Dźwięki grają tylko moduł widoczny i główny — cztery ramki nie dzwonią czterokrotnie (gk-dzwieki.js bez zmian).
    try {
      const D = okno.GKDzwieki;
      if (D && typeof D.zagraj === 'function' && !D.__powloka) {
        const oryginal = D.zagraj;
        D.zagraj = function () { return (app === stan.widoczny || app === stan.glowny) ? oryginal.apply(this, arguments) : false; };
        D.__powloka = true;
      }
    } catch (e) { /* bez dźwięków */ }
    if (typeof hala.na === 'function') {
      hala.na('start', s => naSesje(app, hala, Object.assign({ start: true }, s || {})));
      hala.na('sesja', s => naSesje(app, hala, s || {}));
    }
    if (stan.tryb === 'menu') trybMenuRamki(app, true);
    obserwujMenu(app);
    obserwujOkna(app);
    // Ekran modułu w adresie powłoki (F5 — odswiezAdres): kotwica (UR, KJ), wpis historii ramki (Produkcja: pushState, Wstecz w ramce).
    try {
      const poZmianie = () => { if (app === stan.widoczny) setTimeout(odswiezAdres, 0); };
      okno.addEventListener('hashchange', poZmianie);
      okno.addEventListener('popstate', poZmianie);
      const hs = okno.history, push = hs.pushState;
      if (!hs.__powloka) {
        hs.pushState = function () { const w = push.apply(hs, arguments); poZmianie(); return w; };
        hs.__powloka = true;
      }
    } catch (e) { /* ramka zamknięta */ }
    // Motyw osoby (data-motyw, kontrast, tekst) z modułu głównego także na menu powłoki.
    if (app === stan.glowny) kopiujWyglad(okno);
    if (mod.zglos) mod.zglos(mod);
    zaplanujPrzelicz();
  }

  function kopiujWyglad(okno) {
    try {
      const z = okno.document.documentElement, do_ = doc.documentElement;
      const kopiuj = () => {
        for (const a of Array.from(do_.attributes)) if (a.name.startsWith('data-') && !z.hasAttribute(a.name)) do_.removeAttribute(a.name);
        for (const a of Array.from(z.attributes)) if (a.name.startsWith('data-')) do_.setAttribute(a.name, a.value);
      };
      kopiuj();
      new okno.MutationObserver(kopiuj).observe(z, { attributes: true });
    } catch (e) { /* inny wygląd — nic groźnego */ }
  }

  /* Logowanie w module (konto.js po sukcesie, w powłoce). Hasło zostaje tylko w zmiennej do rozesłania, najwyżej 30 s. */
  function poZalogowaniu(dane) {
    const d = dane || {};
    if (stan.rozsylam) return;                                 // to nasze własne rozsyłanie loguje moduł
    if (d.haslo) zapamietajHaslo(d.identyfikator, d.haslo);
    const mod = stan.moduly_[d.aplikacja];
    if (mod && mod.hala) zaplanujUstal(d.aplikacja, mod.hala);
  }

  /* Audyt 0529: hub nie wpuścił osoby przez moduł ramki (Prezes, ekran przez /lider/), a wskazał wejście, które ją wpuszcza
     (403 „inne_wejscie”, konto.js → przejdzDoWejscia). To samo logowanie w ramce tego modułu — hasło tylko w zmiennej (30 s);
     dalej jak zwykłe logowanie w module: poZalogowaniu → ustal (zwykle tryb „jedna”, ramka źródła znika). false — nie wyszło. */
  async function przeniesLogowanie(dane) {
    const d = dane || {};
    const m = d.wejscie;
    if (!MODULY.includes(m) || !d.identyfikator || !d.haslo || stan.rozsylam) return false;
    zapamietajHaslo(d.identyfikator, d.haslo);
    const mod = await czekajNaModul(m);
    if (!mod || !mod.hala || !stan.haslo) return false;
    try {
      const K = mod.okno && mod.okno.HalaKonto;
      const dl = { identyfikator: stan.identyfikator, pin: stan.haslo };
      if (mod.hala.zalogowany()) {
        // Ramka zalogowana na kogoś innego (wspólny telefon) — wylogowanie tylko tej ramki, jej kolejka zostaje.
        stan.wylogowuje = true;
        try { await mod.hala.wyloguj(); } finally { stan.wylogowuje = false; }
      }
      if (K && K.zaloguj) await K.zaloguj(mod.hala, dl);
      else { await mod.hala.zaloguj(dl); poZalogowaniu({ aplikacja: m, identyfikator: dl.identyfikator, haslo: dl.pin }); }
      return !!mod.hala.zalogowany();
    } catch (e) {
      zapomnijHaslo();
      return false;
    }
  }

  function naSesje(app, hala, s) {
    if (stan.wylogowuje || stan.rozsylam) return;
    if (s.zalogowany && hala.pracownik) {
      const nowaOsoba = !stan.osoba || stan.osoba.id !== hala.pracownik.id;
      // Po logowaniu formularzem konto.js woła poZalogowaniu tuż po tym zdarzeniu — setTimeout daje mu pierwszeństwo (hasło do rozesłania).
      if (nowaOsoba || app === stan.glowny || stan.tryb === 'czekaj') setTimeout(() => zaplanujUstal(app, hala), 0);
      else zaplanujPrzelicz();
      return;
    }
    if (s.zalogowany === false) {
      if (s.powod === 'wyloguj') { wylogujWszystkie(app); return; }
      if (app === stan.glowny && !s.start) pokazLogowanie();
      if (app === stan.glowny && s.start && stan.tryb !== 'czekaj') pokazLogowanie();
    }
  }

  function zaplanujUstal(app, hala) {
    const poprzednie = stan.ustalam || Promise.resolve();
    stan.ustalam = poprzednie.then(() => ustal(app, hala)).catch(e => {
      if (global.console) global.console.error('[GK] powłoka:', e && e.message);
    });
    return stan.ustalam;
  }

  async function ustal(app, hala) {
    if (!hala.zalogowany || !hala.zalogowany() || !hala.pracownik) return;
    const p = hala.pracownik;
    const kontrakt = hala.kontrakt || stan.kontrakt;
    const d = decyzja(modulyRol(p.role, kontrakt), E);
    const ta = stan.osoba && stan.osoba.id === p.id && stan.tryb === d.tryb && stan.moduly.join() === d.moduly.join();
    stan.osoba = { id: p.id, nazwa: p.nazwa, role: [].concat(p.role || []) };
    stan.kontrakt = kontrakt;
    stan.moduly = d.moduly; stan.glowny = d.glowny; stan.tryb = d.tryb;

    if (d.tryb === 'bezposredni') {
      // Ta osoba ma tylko moduł tego wejścia: dzisiejsza aplikacja (index.html) — ta sama baza, sesja odtworzy się bez logowania.
      if (app !== E && stan.haslo) await rozeslij(p, app, [E]);
      await wylogujObce([E]);
      zapomnijHaslo();
      zapisz({ sam: true });
      global.location.replace('index.html' + global.location.hash);
      return;
    }
    zapisz({ moduly: d.moduly });
    if (d.tryb === 'jedna') {
      doc.body.classList.remove('gk-powloka-z-menu');
      if (stan.haslo) await rozeslij(p, app, d.moduly);
      await wylogujObce(d.moduly);
      for (const m of Object.keys(stan.moduly_)) if (!d.moduly.includes(m)) await usunRamke(m);
      trybMenuRamki(d.glowny, false);
      kotwicaStartu();
      pokazModul(d.glowny);
      zapomnijHaslo();
      return;
    }
    // Menu: najpierw główny, potem pozostałe po kolei (telefon kierownika nie wczytuje czterech aplikacji naraz).
    for (const m of d.moduly) { zapewnijRamke(m); trybMenuRamki(m, true); }
    /* 21.12 (właściciel, Safari w Docku): menu boczne z osobą i plakietkami tylko wtedy, gdy moduł główny jest zalogowany na tę osobę.
       Logowanie w innym module (pierwsze uruchomienie z wejścia Produkcji) albo sesja innej ramki pokazywały menu obok formularza
       logowania modułu głównego, gdy rozesłanie hasła do niego nie wyszło. Teraz w takim razie zostaje sam formularz na cały ekran. */
    const pokazMenu = () => { doc.body.classList.add('gk-powloka-z-menu'); wpiszOsobe(); };
    if (app === d.glowny) pokazMenu();
    if (!ta || !stan.widoczny || !d.moduly.includes(stan.widoczny)) pokazModul(kotwicaStartu() || d.glowny);
    if (stan.haslo) await rozeslij(p, app, d.moduly);
    if (app !== d.glowny) {
      const g = await czekajNaModul(d.glowny);
      // Moduł główny nie wstał (bez sieci) — menu jak dotąd; gdy wstanie bez sesji, jego 'start' i tak pokaże logowanie (naSesje).
      if (!g || !g.hala || zalogowanyNa(g.hala, p)) pokazMenu(); else pokazLogowanie();
    }
    await wylogujObce(d.moduly);
    for (const m of Object.keys(stan.moduly_)) if (!d.moduly.includes(m)) await usunRamke(m);
    zapomnijHaslo();
    zaplanujPrzelicz();
  }

  function zalogowanyNa(h, osoba) {
    try { return !!(h.zalogowany() && h.pracownik && h.pracownik.id === osoba.id); } catch (e) { return false; }
  }

  let kotwicaPoStarcie = null;
  function kotwicaStartu() {
    if (kotwicaPoStarcie === null) return null;
    const k = modulZKotwicy(kotwicaPoStarcie, stan.moduly, E, stan.glowny);
    kotwicaPoStarcie = null;
    // Kotwica powłoki zużyta — to samo powiadomienie drugi raz (ten sam adres) znów da hashchange.
    try { global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) { /* stara przeglądarka */ }
    otworzWModule(k.modul, k.kotwica, true);      // F5 na ekranie modułu: ekran wraca bez dodatkowego wpisu historii ramki
    return k.modul;
  }

  /* Rozesłanie logowania: każdy moduł osoby poza źródłem — ramka, czekamy na moduł, zalogowany na tę osobę → nic; na inną → wyloguj
     (jego kolejka zostaje), potem HalaKonto.zaloguj tym samym identyfikatorem i hasłem. Błąd → moduł pokaże swój ekran logowania. */
  async function rozeslij(osoba, zrodlo, moduly) {
    const cele = moduly.filter(m => m !== zrodlo);
    const gotowe = cele.map(m => czekajNaModul(m));
    stan.rozsylam = true;
    try {
      for (let i = 0; i < cele.length; i++) {
        const mod = await gotowe[i];
        if (!mod || !mod.hala) continue;
        const h = mod.hala;
        if (h.zalogowany() && h.pracownik && h.pracownik.id === osoba.id) continue;
        if (!stan.haslo) break;                                   // minęło 30 s — reszta zaloguje się sama na ekranie modułu
        try {
          if (h.zalogowany()) await h.wyloguj();
          const K = mod.okno && mod.okno.HalaKonto;
          const dane = { identyfikator: stan.identyfikator, pin: stan.haslo };
          // bezPowloki: konto.js nie zgłasza tego logowania z powrotem (poZalogowaniu) — bez pętli.
          if (K && K.zaloguj) await K.zaloguj(h, dane, { bezPowloki: true }); else await h.zaloguj(dane);
        } catch (e) { /* moduł pokaże swoje logowanie (np. bez sieci) */ }
      }
    } finally {
      stan.rozsylam = false;
    }
  }

  /* Ramki, których osoba nie ma (np. wejście E u mechanika): wylogowanie — kolejka zapisów zostaje w bazie modułu. */
  async function wylogujObce(moduly) {
    stan.wylogowuje = true;
    try {
      for (const [m, mod] of Object.entries(stan.moduly_)) {
        if (moduly.includes(m) || !mod.hala) continue;
        try { if (mod.hala.zalogowany()) await mod.hala.wyloguj(); } catch (e) { /* i tak usuwamy ramkę */ }
      }
    } finally { stan.wylogowuje = false; }
  }

  async function wylogujWszystkie(zrodlo) {
    if (stan.wylogowuje) return;
    stan.wylogowuje = true;
    zapomnijHaslo();
    try {
      for (const [m, mod] of Object.entries(stan.moduly_)) {
        if (m === zrodlo || !mod.hala) continue;
        try { if (mod.hala.zalogowany()) await mod.hala.wyloguj(); } catch (e) { /* ramka zamknięta */ }
      }
    } finally { stan.wylogowuje = false; }
    stan.osoba = null;
    pokazLogowanie();
  }

  function pokazLogowanie() {
    doc.body.classList.remove('gk-powloka-z-menu');
    stan.podpisMenu = '';
    for (const m of Object.keys(stan.moduly_)) trybMenuRamki(m, false);
    pokazModul(stan.glowny);
  }

  function wyloguj() {
    const gl = stan.moduly_[stan.glowny];
    return wylogujWszystkie(null).then(() => {
      if (gl && gl.hala && gl.hala.zalogowany()) return gl.hala.wyloguj();
    });
  }

  // ---------------------------------------------- otwieranie (menu, kotwice, powiadomienia)

  /* location.replace('#x') wołane z powłoki liczy adres względem strony POWŁOKI (dokument wołającego) — pełny adres ramki z nową kotwicą. */
  function zamienKotwice(l, kotwica) { l.replace(String(l.href).split('#')[0] + kotwica); }

  /* zamien — kotwica ramki podmienia jej bieżący wpis historii (start po F5, przejście z innego modułu: jedno „Wstecz” = poprzedni moduł). */
  function otworzWModule(m, kotwica, zamien) {
    const mod = zapewnijRamke(m);
    if (kotwica) {
      const ustaw = () => {
        try {
          const okno = mod.ramka.contentWindow, l = okno.location;
          // Produkcja czyta kotwicę tylko przy starcie strony (dalej chodzi po Lider.stan.ekran, bez hashchange). Audyt po aktualizacji 2
          // (18.12): dotknięcie powiadomienia „#lider/zlecenia” przy otwartej już Produkcji zostawiało ekran Zmiana — wystartowanej
          // Produkcji ekran (także Spedycję z „#spedycja/<data>/<nr>”) otwiera jej własne otworzZAdresu: w tym samym module jeden nowy
          // wpis historii (jak klik w menu), przy przejściu z innego modułu bez wpisu (bezNowegoWpisu). Kotwicę ramki tylko podmieniamy
          // (start jeszcze jej nie przeczytał — przeczyta). Starszy lider/app.js bez otworzZAdresu — jak dotąd.
          const L = m === 'lider' ? okno.Lider : null;
          if (L && typeof L.otworzZAdresu === 'function') {
            zamienKotwice(l, kotwica);
            if (zamien) bezNowegoWpisu(okno, () => L.otworzZAdresu(kotwica)); else L.otworzZAdresu(kotwica);
            return;
          }
          if (zamien) zamienKotwice(l, kotwica); else l.hash = kotwica;
          const e = String(kotwica).replace(/^#/, '');
          if (zamien && L && L.ekrany && L.ekrany[e] && typeof L.pokazEkran === 'function' && (!L.ekranDostepny || L.ekranDostepny(e))) L.pokazEkran(e, { bezHistorii: true });
        } catch (e) { /* ramka w drodze */ }
      };
      if (mod.hala) ustaw(); else mod.gotowy.then(ustaw);
    }
  }

  /* GKPowloka.otworz('panel', '#administracja') albo otworz('#ur/awaria/7') (kotwica powłoki, powiadomienie, odnośnik do innego modułu).
     Audyt końcowy 18.12: przejście do innego modułu to nowy wpis historii powłoki („Wstecz” wraca, np. z Ról Zakładu do Ustawień UR). */
  function otworz(modulLubKotwica, kotwica, zAdresu) {
    let m = modulLubKotwica, k = kotwica || '';
    if (!MODULY.includes(m)) { const z = modulZKotwicy(modulLubKotwica, stan.moduly, E, stan.glowny); m = z.modul; k = z.kotwica; }
    if (!stan.moduly.includes(m)) m = stan.glowny;
    const zmiana = stan.widoczny !== m;
    otworzWModule(m, k, zmiana);
    pokazModul(m, zmiana && !zAdresu ? 'krok' : undefined);   // zAdresu: kotwica powłoki dała już swój wpis (hashchange)
  }

  // ---------------------------------------------- menu powłoki

  function widoczny(el, okno) {
    if (!el || el.hidden) return false;
    // .w-wiecej na telefonie ma display:none z hala.css (dolny pasek) — o widoczności „rolą” decyduje reszta klas.
    const wiecej = el.classList.contains('w-wiecej');
    if (wiecej) el.classList.remove('w-wiecej');
    let ok = true;
    try { ok = okno.getComputedStyle(el).display !== 'none'; } catch (e) { ok = true; }
    if (wiecej) el.classList.add('w-wiecej');
    return ok;
  }

  function napis(el, wybor) {
    const k = el.cloneNode(true);
    k.querySelectorAll('.plakietka, .ikona, .ik, ' + (wybor === 'telefon' ? '.tylko-komputer' : '.tylko-telefon')).forEach(x => x.remove());
    return k.textContent.replace(/\s+/g, ' ').trim();
  }

  function pozycjeModulu(m) {
    const mod = stan.moduly_[m];
    if (!mod || !mod.okno || !mod.hala || !mod.hala.zalogowany()) return [];
    let d;
    try { d = mod.ramka.contentDocument; } catch (e) { return []; }
    if (!d) return [];
    return Array.from(d.querySelectorAll(POZYCJE_MENU)).filter(el => widoczny(el, mod.okno)).map(el => {
      const ik = el.querySelector('[data-ikona]');
      const pl = el.querySelector('.plakietka');
      return {
        modul: m, klucz: klucz(el), podpis: napis(el, 'komputer'), krotki: napis(el, 'telefon'),
        ikona: ik ? ik.getAttribute('data-ikona') : 'wiecej',
        plakietka: pl && !pl.hidden ? pl.textContent.trim() : '',
        wWiecej: el.classList.contains('w-wiecej'),
        wybrana: el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-current') === 'true' || el.getAttribute('aria-selected') === 'true',
        akcja: el.classList.contains('menu-akcja'), awaria: el.classList.contains('awaria'),
      };
    });
  }

  function obserwujMenu(m) {
    const mod = stan.moduly_[m];
    try {
      if (mod.obserwator) mod.obserwator.disconnect();
      const d = mod.ramka.contentDocument;
      const o = new mod.okno.MutationObserver(zaplanujPrzelicz);
      const nav = d.querySelector('.hala-menu');
      if (nav) o.observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-current', 'aria-selected'] });
      if (d.body) o.observe(d.body, { attributes: true, attributeFilter: ['class'] });
      const apl = d.getElementById('aplikacja');
      if (apl) o.observe(apl, { attributes: true, attributeFilter: ['hidden'] });
      mod.obserwator = o;
    } catch (e) { /* ramka bez menu */ }
  }

  let zegarPrzeliczenia = null;
  function zaplanujPrzelicz() {
    if (zegarPrzeliczenia) return;
    zegarPrzeliczenia = setTimeout(() => { zegarPrzeliczenia = null; przelicz(); }, 40);
  }

  function przelicz() {
    if (stan.tryb !== 'menu' || !stan.osoba) return;
    odswiezAdres();                       // Produkcja zmienia ekran bez kotwicy — widać to po aria-current jej menu (obserwator)
    const pozycje = {};
    for (const m of stan.moduly) pozycje[m] = pozycjeModulu(m);
    const grupy = scalMenu(stan.moduly, pozycje, stan.glowny);
    const tel = podzialTelefon(grupy);
    const podpis = JSON.stringify([grupy, stan.widoczny, stan.wiecejOtwarte, !!stan.wiecejKomputer]);
    if (podpis === stan.podpisMenu) return;
    stan.podpisMenu = podpis;
    rysujMenu(grupy, tel);
    rysujWiecej(tel.wiecej, tel.pasek);
  }

  function przyciskPozycji(p, naPasku, wiecejArkusz) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.dataset.powloka = p.modul + ':' + p.klucz;
    if (wiecejArkusz) b.className = 'przycisk';
    else if (!naPasku) b.className = 'w-wiecej';
    if (p.awaria && !wiecejArkusz) b.classList.add('awaria');
    if (p.akcja && !wiecejArkusz) b.classList.add('gk-powloka-akcja');   // „Zgłoś awarię” Panelu — wygląd jak .menu-akcja w panel.css
    b.appendChild(ikona(p.ikona, 20));
    if (!wiecejArkusz && p.krotki && p.krotki !== p.podpis) {
      const a = doc.createElement('span'); a.className = 'tylko-komputer'; a.textContent = p.podpis; b.appendChild(a);
      const t = doc.createElement('span'); t.className = 'tylko-telefon'; t.textContent = p.krotki; b.appendChild(t);
    } else {
      const s = doc.createElement('span'); s.textContent = p.podpis; b.appendChild(s);
    }
    if (p.plakietka) { const pl = doc.createElement('span'); pl.className = 'plakietka'; pl.textContent = p.plakietka; b.appendChild(pl); }
    if (!wiecejArkusz && p.wybrana && p.modul === stan.widoczny && !stan.wiecejOtwarte) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => kliknij(p));
    return b;
  }

  function rysujMenu(grupy, tel) {
    const nav = doc.getElementById('menu-powloki');
    const stopka = nav.querySelector('.hala-menu-stopka');
    nav.querySelectorAll('[data-powloka], .gk-powloka-grupa, [data-powloka-wiecej], [data-powloka-rozwin]').forEach(x => x.remove());
    const naPasku = new Map(tel.pasek.map((p, i) => [p.modul + ':' + p.klucz, i]));
    const dodaj = (p, klasa) => {
      const k = p.modul + ':' + p.klucz;
      const b = przyciskPozycji(p, naPasku.has(k));
      if (naPasku.has(k)) b.style.setProperty('--pasek-kolejnosc', String(naPasku.get(k)));
      if (klasa) b.classList.add(klasa);
      nav.insertBefore(b, stopka);
      return b;
    };
    const plaskie = plaskieMenu(grupy);
    if (stan.glowny === 'panel') {
      // 21.12 (właściciel): kierownictwo — 6 ekranów, rozwijane „Więcej”, kreska, Ustawienia (menuKadry). Telefon: ten sam nav jest paskiem —
      // pozycje spoza paska mają .w-wiecej (schowane), przycisk rozwijania i grupa są tylko na komputerze.
      const m = menuKadry(plaskie);
      for (const { p } of m.glowne) dodaj(p);
      if (m.wiecej.length) {
        const wybranaWGrupie = m.wiecej.some(({ p }) => p.wybrana && p.modul === stan.widoczny && !stan.wiecejOtwarte);
        const otwarte = !!stan.wiecejKomputer || wybranaWGrupie;
        const r = doc.createElement('button');
        r.type = 'button';
        r.className = 'tylko-komputer gk-powloka-rozwin';
        r.dataset.powlokaRozwin = '1';
        r.setAttribute('aria-expanded', String(otwarte));
        r.appendChild(ikona('wiecej', 20));
        const t = doc.createElement('span'); t.className = 'gk-powloka-napis'; t.textContent = 'Więcej'; r.appendChild(t);
        const suma = otwarte ? '' : sumaPlakietek(m.wiecej.map(x => x.p));
        if (suma) { const pl = doc.createElement('span'); pl.className = 'plakietka'; pl.textContent = suma; r.appendChild(pl); }
        const sz = ikona(otwarte ? 'szewron-gora' : 'szewron-dol', 16); sz.classList.add('gk-powloka-szewron'); r.appendChild(sz);
        r.addEventListener('click', () => { stan.wiecejKomputer = !otwarte; stan.podpisMenu = ''; przelicz(); });
        nav.insertBefore(r, stopka);
        for (const { p } of m.wiecej) { const b = dodaj(p, 'gk-powloka-w-grupie'); if (!otwarte) b.classList.add('gk-powloka-zwiniete'); }
      }
      for (const { p } of m.ustawienia) dodaj(p, 'gk-powloka-kreska');
    } else {
      // Właściciel 19.12 (noc): jedno płaskie menu — bez nagłówków działów; na telefonie kolejność paska z podzialTelefon (--pasek-kolejnosc).
      // 21.12: kolejność jak w arkuszu „Więcej” (kolejnoscMenuKomputera); Ustawienia na dole, pod nimi w stopce Instrukcja i Wyloguj.
      // 21.12 (wieczór): KPI zeszło z paska telefonu do „Więcej” — w menu komputera zostaje na dawnym miejscu (przy ekranach paska).
      const jakNaPasku = y => naPasku.has(y.modul + ':' + y.klucz) || (y.modul === stan.glowny && (y.klucz === 'wyniki' || y.klucz === 'kpi'));
      for (const x of kolejnoscMenuKomputera(plaskie, jakNaPasku)) {
        dodaj(x.p, x.glowny && x.p.klucz === 'administracja' ? 'gk-powloka-kreska' : '');
      }
    }
    const w = doc.createElement('button');
    w.type = 'button';
    w.className = 'tylko-telefon';
    w.dataset.ekran = 'wiecej';
    w.dataset.powlokaWiecej = '1';
    w.appendChild(ikona('wiecej', 24));
    const s = doc.createElement('span'); s.textContent = 'Więcej'; w.appendChild(s);
    // 21.12: plakietka zbiorcza pozycji schowanych w „Więcej” (Przeglądy, Alerty…) — jak plakietki pozycji paska.
    const naPaskuKlucze = new Set(tel.pasek.map(p => p.modul + ':' + p.klucz));
    const sumaW = sumaPlakietek(plaskie.map(x => x.p).filter(p => !naPaskuKlucze.has(p.modul + ':' + p.klucz)));
    if (sumaW) { const pl = doc.createElement('span'); pl.className = 'plakietka'; pl.textContent = sumaW; w.appendChild(pl); }
    if (stan.wiecejOtwarte) w.setAttribute('aria-current', 'page');
    w.addEventListener('click', () => (stan.wiecejOtwarte ? zamknijWiecej() : otworzWiecej()));
    nav.insertBefore(w, stopka);
    stopkaInstrukcji(stopka);
    przypnijDol(nav);
  }

  /* Audyt 22.12 (pkt 4): na komputerze po rozwinięciu „Więcej” lista menu była dłuższa niż okno (1366 × 860) i stopka z wersją wychodziła
     pod dolną krawędź. Teraz lista się przewija, a dół — kreska z Ustawieniami, Instrukcja, Wyloguj i wersja — stoi zawsze widoczny, jak
     w szufladzie telefonu. Pozycje dołu są dziećmi tego samego <nav> (wygląd z hala.css idzie po `.hala-menu > :is(a, button)`), więc
     zamiast owijać je w osobny blok przyklejamy każdą (position: sticky, powloka.css) z odległością od dołu równą wysokości tego, co stoi
     pod nią. Telefon (pasek dolny) — bez przyklejania. Liczymy po każdym rysowaniu menu, po zmianie stopki (wersja dochodzi później) i okna. */
  function przypnijDol(nav) {
    if (!nav) return;
    const komputer = !!(global.matchMedia && global.matchMedia('(min-width: 821px)').matches);
    const dzieci = [...nav.children];
    const start = dzieci.findIndex(x => x.classList.contains('gk-powloka-kreska'));
    let dol = 0;
    for (let i = dzieci.length - 1; i >= 0; i--) {
      const x = dzieci[i];
      const wDole = komputer && (x.classList.contains('hala-menu-stopka') || (start >= 0 && i >= start));
      x.classList.toggle('gk-powloka-przypiete', wDole);
      if (!wDole) { x.style.removeProperty('--gk-dol'); continue; }
      x.style.setProperty('--gk-dol', dol + 'px');
      dol += x.getBoundingClientRect().height;      // schowana pozycja (Więcej telefonu) ma 0
    }
    if (!nav.gkPrzypiety) {
      nav.gkPrzypiety = true;
      const znowu = () => przypnijDol(nav);
      global.addEventListener('resize', znowu);
      const st = nav.querySelector('.hala-menu-stopka');
      if (st && global.ResizeObserver) new global.ResizeObserver(znowu).observe(st);
    }
  }


  /* Audyt po aktualizacji 2 (18.12): na komputerze „Instrukcja” jest w stopce menu modułu (konto.js → HalaKonto.stopkaMenu), a w powłoce
     menu modułów jest schowane — osoba z kilkoma modułami (Kierownik zakładu, Menedżer, Prezes, Lider UR, Kierownik KJ, Lider Magazynu)
     nie miała na komputerze jak otworzyć Instrukcji ani „Co nowego” na jej górze. Ten sam wiersz co w modułach (hala.css
     .hala-menu-instrukcja — tylko komputer), nad „Wyloguj”; Instrukcja modułu głównego (telefon: pozycja „Instrukcja” w jego Więcej). */
  function stopkaInstrukcji(stopka) {
    if (!stopka || !stan.glowny) return;
    let a = doc.getElementById('powloka-instrukcja');
    if (!a) {
      a = doc.createElement('a');
      a.className = 'hala-menu-instrukcja';
      a.id = 'powloka-instrukcja';
      a.target = '_blank'; a.rel = 'noopener';
      const s = doc.createElement('span'); s.textContent = 'Instrukcja';
      a.appendChild(ikona('notatka', 20)); a.appendChild(s);
      stopka.prepend(a);
    }
    a.href = '../' + stan.glowny + '/instrukcja.html';
    // Przegląd spójności 22.12: wersja programu na samym dole menu, małym szarym pismem — jak w modułach (HalaKonto.stopkaMenu) i w menu
    // GK Strefa Płyt. Stempel modułu głównego (te same pliki wspólne we wszystkich wejściach), pełny opis w podpowiedzi.
    let w = doc.getElementById('powloka-wersja');
    if (!w) {
      w = doc.createElement('p');
      w.className = 'hala-menu-wersja';
      w.id = 'powloka-wersja';
      stopka.append(w);
    }
    // 22.12 (właściciel): data wydania serwera — hala modułu głównego pyta hub (/api/v1/info); ramka zgłasza się chwilę po pierwszym
    // rysowaniu menu, więc wersję wpisujemy jeszcze raz, gdy hala już jest.
    const halaGlownego = (stan.moduly_[stan.glowny] || {}).hala || null;
    const klucz = stan.glowny + (halaGlownego ? ':hala' : '');
    if (w.dataset.modul !== klucz && global.HalaAktualizacja) {
      w.dataset.modul = klucz;
      global.HalaAktualizacja.wpiszWersje(w, stan.glowny, halaGlownego);
    }
  }

  /* Decyzja właściciela 22.12: „Więcej” na telefonie = wysuwane menu boczne jak w GK Strefa Płyt (HalaSzuflada, szuflada.js) — na górze
     znak, osoba, rola, „GK Produkcja”, pełna lista ekranów (ta sama kolejność ukladWiecej co dotąd: Kody QR, u kierownictwa RCP…),
     w stopce Ustawienia, Instrukcja, Wyloguj i wersja. Dawna nakładka na cały ekran (section#wiecej-powloki) znika — szuflada ma to samo
     id i ten sam układ [data-lista] > nav. */
  let szuf = null;
  function szuflada() {
    if (szuf || !global.HalaSzuflada) return szuf;
    const stara = doc.getElementById('wiecej-powloki');
    if (stara && stara.tagName !== 'DIALOG') stara.remove();
    szuf = global.HalaSzuflada.nowa({ id: 'wiecej-powloki', poZamknieciu: () => {
      if (!stan.wiecejOtwarte) return;
      stan.wiecejOtwarte = false;
      stan.podpisMenu = '';
      zaplanujPrzelicz();
    } });
    return szuf;
  }
  function wybrana(b, p) {
    if (p.wybrana && p.modul === stan.widoczny) b.setAttribute('aria-current', 'page');
    return b;
  }
  function naSzuflade(b) {
    b.className = 'hala-szuflada-pozycja';
    const s = Array.from(b.children).filter(x => x.tagName === 'SPAN' && !x.classList.contains('ikona') && !x.classList.contains('plakietka')).pop();
    if (s) s.className = 'hala-szuflada-napis';
    return b;
  }

  function rysujWiecej(sekcje, pasek) {
    const s = szuflada();
    if (!s) return;
    /* Właściciel 19.12 (noc): jedna płaska lista jak menu komputera — bez nagłówków działów, ekrany działów przed Ustawieniami;
       Ustawienia i pozycje ekranu Więcej modułu głównego (Kody QR, Instrukcja…) na końcu (22.12: Ustawienia i Instrukcja w stopce). */
    // Bez powtórek: pozycje arkusza i paska (KPI stoi na pasku kierownictwa, a ekran Więcej Zakładu też je ma).
    const juz = new Set([...(sekcje || []).flatMap(s => s.pozycje), ...(pasek || [])].flatMap(p => [p.podpis, p.krotki]).filter(Boolean));
    const glownyModul = sekcje && sekcje[0] ? sekcje[0].modul : null;
    const elementy = [];
    for (const { p } of plaskieMenu(sekcje)) {
      // Właściciel 19.12 („Tak, jedna lista”): zamiast „Pozostałe — <moduł>” (drugie „Więcej”) — pozycje ekranu Więcej modułu wprost tutaj.
      const wpisy = p.klucz === 'wiecej' && p.modul === glownyModul ? wpisyWiecejModulu(p.modul, juz) : null;
      if (wpisy && wpisy.length) { for (const w of wpisy) elementy.push({ podpis: w.podpis, el: () => przyciskWpisu(w) }); continue; }
      elementy.push({ podpis: p.podpis || p.krotki || '', el: () => wybrana(przyciskPozycji(p, false, true), p) });
    }
    // Jak w Strefie: pełna lista ekranów — na górze ekrany dolnego paska (Pulpit…, wybrany w pomarańczu), pod nimi reszta w kolejności
    // ukladWiecej (Kody QR aplikacji, u kierownictwa RCP, …).
    const naPasku = (pasek || []).map(p => naSzuflade(wybrana(przyciskPozycji(p, false, true), p)));
    const pozycje = naPasku.concat(ukladWiecej(elementy, { rcpNaGorze: stan.glowny === 'panel' }).map(x => naSzuflade(x.el())));
    const P = global.HalaSzuflada;
    const stopka = [];
    if (stan.glowny && !elementy.some(x => x.podpis === 'Instrukcja')) {
      const adres = '../' + stan.glowny + '/instrukcja.html';
      stopka.push(P.pozycja({ ikona: 'notatka', podpis: 'Instrukcja', klik: () => { global.open(adres, '_blank', 'noopener'); zamknijWiecej(); } }));
    }
    stopka.push(P.pozycja({ ikona: 'wyloguj', podpis: 'Wyloguj', klik: () => { zamknijWiecej(); wyloguj(); } }));
    const w = doc.getElementById('powloka-wersja');
    P.wypelnij(s, pozycje, stopka, w && w.textContent.trim() ? { tekst: w.textContent.trim(), title: w.title } : null);
    s.naglowek({ nazwa: (doc.getElementById('powloka-kto') || {}).textContent, rola: (doc.getElementById('powloka-rola') || {}).textContent });
  }

  /* Pozycje ekranu „Więcej” modułu (Liczniki, Moje zgłoszenia, Ustawienia, Kody QR aplikacji, Instrukcja…) — moduł rysuje ekran sam,
     więc rysujemy go na boku (element bez dokumentu na ekranie) tą samą funkcją i czytamy pozycje. Te, które już są w arkuszu (Statystyki,
     Przeglądy: plan — telefonowe kopie pozycji menu), pomijamy. Błąd albo starszy moduł → null, zostaje dawne „Pozostałe — <moduł>”. */
  const WPISY_WIECEJ = '.menu > a, .menu > button, .menu-wiecej > a, .menu-wiecej > button, #wiecej-lista > button, [data-pozycja-stopki]';
  function ekranWiecejModulu(m) {
    const mod = stan.moduly_[m];
    const okno = mod && mod.okno, d = mod && mod.ramka && mod.ramka.contentDocument;
    if (!okno || !d) return null;
    const def = ['UR', 'KJ', 'Lider'].map(n => okno[n] && okno[n].ekrany && okno[n].ekrany.wiecej).find(x => x && typeof x.rysuj === 'function');
    if (def) { const div = d.createElement('div'); def.rysuj(div); return div; }
    return d.getElementById('wiecej');           // Zakład (Panel): ekran Więcej stoi w index.html, lista dopisywana przez panel.js
  }
  function napisWpisu(el) {
    const k = el.cloneNode(true);
    k.querySelectorAll('.ikona, .ik, svg, .plakietka').forEach(x => x.remove());
    return k.textContent.replace(/\s+/g, ' ').trim();
  }
  function wpisyWiecejModulu(m, juz) {
    try {
      const ekran = ekranWiecejModulu(m);
      if (!ekran) return null;
      const okno = stan.moduly_[m].okno;
      const wynik = [];
      for (const el of ekran.querySelectorAll(WPISY_WIECEJ)) {
        if (el.hidden || el.classList.contains('tylko-komputer')) continue;
        const podpis = napisWpisu(el);
        if (!podpis || juz.has(podpis)) continue;
        juz.add(podpis);
        // Ikona: moduły wstawiają gotowy SVG z gk-ikony.js (bez nazwy) — bierzemy ten sam rysunek (to nasz kod z tej samej strony, nie dane).
        const ik = el.querySelector('.ik svg, .ikona svg, svg');
        const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
        wynik.push({ modul: m, podpis, svg: ik ? ik.outerHTML : '',
          kotwica: href.charAt(0) === '#' && href.length > 1 ? href : '',
          nowaKarta: el.tagName === 'A' && el.target === '_blank' ? new okno.URL(href, okno.location.href).href : '' });
      }
      return wynik;
    } catch (e) { return null; }
  }
  function przyciskWpisu(w) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'przycisk';
    b.dataset.powlokaWpis = w.modul + ':' + w.podpis;
    const ik = ikona(w.svg ? '' : 'wiecej', 20);
    if (w.svg) ik.innerHTML = w.svg;
    b.appendChild(ik);
    const s = doc.createElement('span'); s.textContent = w.podpis; b.appendChild(s);
    b.addEventListener('click', () => kliknijWpis(w));
    return b;
  }
  /* Link do ekranu (#liczniki) — moduł otwiera go wprost; Instrukcja — nowa karta od razu (w geście, inaczej przeglądarka blokuje);
     przycisk (Raport zmiany, Kody QR aplikacji…) — pokazujemy ekran Więcej modułu i klikamy tę samą pozycję w nim. */
  function kliknijWpis(w) {
    if (w.nowaKarta) { global.open(w.nowaKarta, '_blank', 'noopener'); zamknijWiecej(); return; }
    const zmiana = stan.widoczny !== w.modul;
    pokazModul(w.modul, 'krok');
    if (w.kotwica) { otworzWModule(w.modul, w.kotwica, zmiana); return; }
    const mod = stan.moduly_[w.modul];
    const el = elementAkcji(w.modul, 'wiecej');
    if (el) kliknijWRamce(mod, el, zmiana);
    let proby = 0;
    const klik = () => {
      try {
        const cel = Array.from(mod.ramka.contentDocument.querySelectorAll(WPISY_WIECEJ))
          .find(x => x.offsetParent !== null && napisWpisu(x) === w.podpis);
        if (cel) { cel.click(); return; }
      } catch (e) { /* ramka w drodze */ }
      if (++proby < 30) setTimeout(klik, 50);
    };
    setTimeout(klik, 0);
  }

  function otworzWiecej() {
    stan.wiecejOtwarte = true;
    stan.podpisMenu = '';
    przelicz();
    const s = szuflada();
    if (s) s.otworz();
  }
  function zamknijWiecej() {
    if (!stan.wiecejOtwarte) return;
    stan.wiecejOtwarte = false;
    if (szuf) szuf.zamknij();
    stan.podpisMenu = '';
    zaplanujPrzelicz();
  }

  /* Audyt końcowy 18.12: klik pozycji INNEGO modułu dawał dwa wpisy historii — nasz (pushState powłoki) i przejście w ramce
     (kotwica UR/KJ, pushState Produkcji) — więc „Wstecz” trzeba było dotknąć dwa razy. Przy zmianie modułu przejście w ramce
     podmienia jej bieżący wpis (location.replace / replaceState): jedno „Wstecz” = poprzedni moduł. W tym samym module bez zmian. */
  function bezNowegoWpisu(okno, fn) {
    const hs = okno.history;
    const wlasny = Object.prototype.hasOwnProperty.call(hs, 'pushState'), push = hs.pushState;
    hs.pushState = function (s, t, u) { return hs.replaceState(s, t, u); };
    try { fn(); } finally { if (wlasny) hs.pushState = push; else delete hs.pushState; }
  }
  function kliknijWRamce(mod, el, zmiana) {
    if (!zmiana) { el.click(); return; }
    const okno = mod.okno || mod.ramka.contentWindow;
    const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
    if (href.charAt(0) === '#' && href.length > 1) {
      if (okno.location.hash !== href) zamienKotwice(okno.location, href);   // ten sam ekran — moduł sam nic nie robi (jak klik w aktywną pozycję)
      return;
    }
    bezNowegoWpisu(okno, () => el.click());
  }

  function kliknij(p) {
    const zmiana = stan.widoczny !== p.modul;
    pokazModul(p.modul, 'krok');
    const mod = stan.moduly_[p.modul];
    try {
      const d = mod.ramka.contentDocument;
      const el = Array.from(d.querySelectorAll(POZYCJE_MENU)).find(x => klucz(x) === p.klucz);
      if (el) kliknijWRamce(mod, el, zmiana);
    } catch (e) { /* moduł się wczytuje */ }
    stan.podpisMenu = '';
    zaplanujPrzelicz();
  }

  /* D4 (18.12): czynność menu innego modułu wywołana z ramki (UR „+ Zgłoś awarię” → panel:awaria, to samo okno co w Zakładzie).
     maAkcje — czy pozycja jest w module osoby i widoczna dla jej roli (moduł sam ją ukrywa, gdy kontrakt nie pozwala); akcja — pokazuje
     moduł i klika pozycję; false, gdy jej nie ma (moduł jeszcze się wczytuje albo osoba go nie ma).
     Audyt końcowy 18.12: opcje.powrot — po zamknięciu okna, które czynność otworzyła (wysłane albo Anuluj), wracamy do modułu, z którego
     ją wywołano (Lider UR zostaje na liście Awarii UR, a nie na Pulpicie Zakładu). Czynność bez okna (np. komunikat „Brak maszyn”) — zostaje. */
  function elementAkcji(modul, k) {
    const mod = stan.moduly.includes(modul) && stan.moduly_[modul];
    if (!mod || !mod.okno || !mod.hala || !mod.hala.zalogowany()) return null;
    try {
      const el = Array.from(mod.ramka.contentDocument.querySelectorAll(POZYCJE_MENU)).find(x => klucz(x) === k);
      return el && !el.hidden ? el : null;
    } catch (e) { return null; }
  }
  function maAkcje(modul, k) { return !!elementAkcji(modul, k); }
  function akcja(modul, k, opcje) {
    if (!elementAkcji(modul, k)) return false;
    const skad = stan.widoczny;
    const powrot = opcje && opcje.powrot ? (MODULY.includes(opcje.powrot) ? opcje.powrot : skad) : null;
    kliknij({ modul, klucz: k });
    if (powrot && powrot !== modul && stan.moduly.includes(powrot)) {
      try {
        const okno = stan.moduly_[modul].ramka.contentDocument.querySelector('dialog[open]');
        if (okno) okno.addEventListener('close', () => wrocDoModulu(powrot, modul), { once: true });
      } catch (e) { /* bez okna — zostajemy */ }
    }
    return true;
  }
  /* Powrót po czynności: nasz wpis modułu jest na wierzchu historii — „Wstecz” (historia bez dodatkowego wpisu), inaczej zwykłe przejście. */
  function wrocDoModulu(m, z) {
    if (stan.widoczny !== z) return;                                  // osoba sama przeszła gdzie indziej
    const h = global.history;
    if (h && h.state && h.state.gkModul === z && typeof h.back === 'function') { h.back(); return; }
    pokazModul(m, 'krok');
  }

  function wpiszOsobe() {
    const p = stan.osoba || {};
    const kto = doc.getElementById('powloka-kto'), rola = doc.getElementById('powloka-rola');
    if (kto) kto.textContent = p.nazwa || '';
    if (rola) rola.textContent = global.Hala && global.Hala.nazwaRoliMenu ? global.Hala.nazwaRoliMenu(p, stan.kontrakt, stan.glowny) : '';
  }

  // ---------------------------------------------- start

  function start() {
    const zapis = czytajZapis();
    const d = decyzjaStartu(zapis, E);
    stan.tryb = d.tryb; stan.moduly = d.moduly; stan.glowny = d.glowny;
    kotwicaPoStarcie = global.location.hash || null;
    if (global.HalaAktualizacja) {
      global.HalaAktualizacja.pilnuj({
        komunikat,
        zajety: () => Object.values(stan.moduly_).some(x => {
          try { return !!(x.okno && x.okno.HalaAktualizacja && x.okno.HalaAktualizacja.zajetyWspolnie()); } catch (e) { return false; }
        }),
      });
    }
    const wyl = doc.getElementById('powloka-wyloguj');
    if (wyl) wyl.addEventListener('click', () => { wyloguj(); });
    // Zasłona menu powłoki pod oknem modułu (sprawdzZaslone): klik w nią wraca fokusem do okna w ramce, Esc zamyka okno ramki.
    const zaslona = doc.createElement('div');
    zaslona.className = 'gk-powloka-zaslona';
    zaslona.setAttribute('aria-hidden', 'true');
    zaslona.addEventListener('click', fokusDoRamki);
    doc.body.appendChild(zaslona);
    doc.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || !stan.zaslona) return;
      ev.preventDefault();
      zamknijOknoRamki();
    });
    // Główny pierwszy; pozostałe dopiero, gdy główny się zgłosi (zaplanowane w ustal po odtworzeniu sesji).
    pokazModul(d.glowny);
    if (d.tryb === 'menu') {
      const gl = stan.moduly_[d.glowny];
      gl.gotowy.then(() => { for (const m of d.moduly) if (m !== d.glowny) zapewnijRamke(m); });
    }
    global.addEventListener('hashchange', () => {
      const h = global.location.hash;
      if (!h || !stan.osoba) return;
      if (global.history.state && global.history.state.gkModul) return;     // nasz wpis modułu (Wstecz/Dalej) — zrobił to popstate
      otworz(h, '', true);
    });
    // Wstecz/Dalej między wpisami modułów (wpiszModulDoAdresu). Wpis bez stanu i bez kotwicy — pierwszy, moduł główny; wpis z obcą
    // kotwicą (powiadomienie) obsłuży hashchange.
    global.addEventListener('popstate', ev => {
      if (stan.tryb !== 'menu' || !stan.osoba) return;
      const z = ev && ev.state && ev.state.gkModul;
      const m = z ? (stan.moduly.includes(z) ? z : stan.glowny) : (global.location.hash ? null : stan.glowny);
      if (m && m !== stan.widoczny) pokazModul(m, 'bez');
    });
    global.addEventListener('resize', () => { stan.podpisMenu = ''; zaplanujPrzelicz(); });
    try {
      if (global.navigator.serviceWorker) global.navigator.serviceWorker.addEventListener('message', ev => {
        const x = ev && ev.data;
        if (x && x.typ === 'otworz' && x.adres) otworz(String(x.adres));
      });
    } catch (e) { /* bez workera */ }
  }

  global.GKPowloka = Object.assign({}, Czyste, {
    E, start, zglosModul, poZalogowaniu, przeniesLogowanie, otworz, wyloguj, akcja, maAkcje,
    _stan: () => ({ tryb: stan.tryb, moduly: stan.moduly.slice(), glowny: stan.glowny, widoczny: stan.widoczny,
      osoba: stan.osoba && stan.osoba.id, maHaslo: !!stan.haslo, ramki: Object.keys(stan.moduly_) }),
  });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
