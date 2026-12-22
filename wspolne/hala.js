/* Hala — wspólny klient dla aplikacji Lidera, UR, KJ i Panelu.

   Jedyne miejsce, w którym aplikacja rozmawia z hubem. Aplikacje NIE wołają
   fetch('/api/…') same — robią to przez ten plik, bo tylko tu jest komplet
   zasad pracy offline:

     * każda zmiana to ZDARZENIE wkładane najpierw do kolejki w telefonie
       (IndexedDB), a dopiero potem wysyłane — zapis nigdy nie czeka na sieć;
     * ekran od razu pokazuje skutek, bo ta sama reguła, którą liczy hub
       (zastosuj), działa tu na kopii stanu + zdarzeniach z kolejki;
     * zdjęcia leżą w telefonie, dopóki hub ich nie potwierdzi;
     * zdarzenie, którego hub nie przyjął, ląduje w „odrzuconych” z powodem
       i NIC stamtąd nie znika samo;
     * wysyłamy tylko zapisy zalogowanej osoby — telefon bywa wspólny.

   Ładowanie: zwykły <script src="…/wspolne/hala.js"></script> (jak w GK Flota),
   potem globalny obiekt Hala. Opis użycia: wspolne/KONTRAKT.md §8.

   Bliźniaki w hubie (wspolne/hub/hala.py) — zmieniasz jedno, zmieniasz drugie
   i dopisujesz przypadek do wspolne/testy/wektory-reduktora.json:
     zastosuj            <-> zastosuj
     brakWymagan         <-> brak_wymagan
     przesuniecieZakladu <-> przesuniecie_zakladu
     zmianaDla           <-> zmiana_dla (z planem zakładu: pole `planowana`)
     planDnia, zmianyDnia, zmianyPlanowe <-> plan_dnia, zmiany_dnia, zmiany_planowe (D95: plan zmian zakładu)
     wystapieniaStale    <-> wystapienia_stale
     dzienHarmonogramu   <-> dzien_harmonogramu (D71: kalendarz zleceń stałych)
     swietaPL            <-> swieta_pl
     celeStalego         <-> cele_stalego (D71: Panel liczy „trafi do N”)
     jestKonflikt        <-> jest_konflikt
     kpiAwarii           <-> kpi_awarii   (etap 3: jedne liczby awarii; MTBF klasyczne — D44)
     wskaznikiOkresu     <-> wskazniki_okresu (D47: Panel → Wskaźniki, „Zakres” liczy hub)
     alertAktywny        <-> alert_aktywny
     moznaAnulowacZlecenie <-> blad_anulowania_zlecenia (D45)
     dzialyKierownika    <-> dzialy_kierownika (D76: zakres kierownika działu)
     dzialyOsoby         <-> dzialy_osoby (D82: działy osoby); mozeOdebracZlecenie <-> blad_odbioru_zlecenia (R2); mozeUrlopOsoby <-> blad_urlopu_osoby (R5)
     jestPrezesem, zlecilPrezes <-> tylko_prezes, Hub._blad_prezesa (1.44.0: Prezes — tylko własne zlecenia; jego zlecenia tylko on)
     podgladPrezesa      <-> podglad_prezesa (1.54.0: Prezes w Produkcji, UR i KJ tylko ogląda)
     postepRozdzialu     <-> postep_rozdzialu  (D76: postęp rozdzielonego zlecenia)
     odbiorPozycji       <-> odbior_pozycji    (D87: odbiór checklisty pozycja po pozycji)
     koniecZwrotu        <-> koniec_zwrotu_zmianowego (D88: zwrot tylko do końca zmiany, bez karencji)
     koniecOdbioru       <-> koniec_odbioru_zmianowego (D88: odbiór zlecenia zmianowego tylko do końca zmiany + karencji)
     oknoZamknieciaZmiany <-> okno_zamkniecia_zmiany (1.33.0: pytanie „Zamknąć zmianę?” przy niepełnej checkliście); pozycjeBezWykonania <-> pozycje_bez_wykonania
     bladWzPozycji, numerWz <-> blad_wz_pozycji (1.48.0: zadania bez odbioru bez „Pomiń”; 1.52.0: pozycja „Dokument WZ” — zdjęcie albo plik, sam numer nie wystarcza) */

(function (global) {
  'use strict';

  const WERSJA_KLIENTA = '0.33.0';
  const PACZKA = 50;                 // zdarzeń na jedno POST
  // Bez limitu prób: zdarzenie to fakt z hali, więc błąd SIECI nigdy go nie wyrzuca —
  // czeka do skutku. Do „odrzuconych” trafia tylko to, czego hub świadomie nie przyjął.

  // ---------------------------------------------------------------- drobiazgi

  function uuid() {
    // crypto.randomUUID istnieje tylko w bezpiecznym kontekście (https / localhost),
    // a aplikacja bywa otwierana z http://192.168… — getRandomValues działa wszędzie.
    if (global.crypto && global.crypto.randomUUID) {
      try { return global.crypto.randomUUID(); } catch (e) { /* niżej */ }
    }
    const b = new Uint8Array(16);
    global.crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  const kopia = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  function iso(d) { return new Date(d).toISOString(); }

  /* Login jak w hubie (hala.py → login_z_nazwy, GK-KONTA §1): „Krzysztof  Hamrol”, „krzysztof.hamrol” → „krzysztof hamrol”.
     Tu tylko klucz mapy znaczników urządzenia (D43) — osobę i tak wskazuje hub. */
  function loginZNazwy(tekst) {
    return String(tekst === null || tekst === undefined ? '' : tekst).toLowerCase().replace(/ł/g, 'l')
      .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[._-]+/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  }

  function bezpiecznyLocalStorage() {
    // Safari w trybie prywatnym rzuca już przy samym dotknięciu localStorage.
    // Próbny odczyt klucza „hala.*”: na GitHub Pages wszystkie programy GK dzielą jedno źródło i jeden localStorage (D33)
    // — hala nie dotyka kluczy bez swojego przedrostka (pilnuje tego t_dostep.py → WspolneZrodlo).
    try { const s = global.localStorage; s.getItem('hala.urzadzenie'); return s; } catch (e) { return null; }
  }

  /* Pamięć trwała (offline 2026-10-19, jak GK Trasy i GK Flota): bez niej przeglądarka przy braku miejsca może po cichu
     skasować IndexedDB strony — razem z kolejką zapisów, które czekają na sieć (awaria zgłoszona bez zasięgu, zdjęcia).
     Prosimy przy starcie i po logowaniu (Chrome chętniej się zgadza, gdy strona jest „używana”, np. po logowaniu albo
     z ekranu początkowego). Odmowa niczego nie psuje — dlatego bez komunikatu. Zwraca obietnicę (testy). */
  function poprosOTrwalaPamiec() {
    try {
      const p = typeof navigator !== 'undefined' ? navigator.storage : null;
      if (!p || typeof p.persist !== 'function') return Promise.resolve(false);
      const juz = typeof p.persisted === 'function' ? p.persisted() : Promise.resolve(false);
      return Promise.resolve(juz).then(t => t || p.persist()).catch(() => false);
    } catch (e) { return Promise.resolve(false); }
  }

  /* ---------------------------------------------------------------- D78: logowanie hasłem bez sieci

     Od 2026-11-26 (właściciel: „całkowicie usunąć PIN z logowania”, kontrakt 1.45.0) — hasłem, nie PIN-em.
     Hub (hala.py → weryfikator_offline) daje po logowaniu sól hasła i weryfikator = HMAC-SHA256(klucz = PBKDF2(hasło, sól,
     200 000), „gk-offline-2|<id osoby>|<znacznik urządzenia>”). Telefon trzyma tylko to — nigdy hasło ani skrót z huba. Bez
     sieci wpisane hasło liczymy tak samo i porównujemy. Ten sam wzór w GK Trasy i GK Flota (web/gk-offline.js). Dawny
     weryfikator PIN-u („gk-offline-1”) nie otwiera już niczego. Potrzebne crypto.subtle (https albo localhost) — bez niego
     logowania bez sieci po prostu nie ma. */
  const WERSJA_OFFLINE = 'gk-offline-2';
  const subtle = () => (global.crypto && global.crypto.subtle) || null;
  const hex = bufor => Array.from(new Uint8Array(bufor), b => b.toString(16).padStart(2, '0')).join('');
  async function liczWeryfikator(pin, sol, iteracje, pracownikId, znacznik) {
    const s = subtle(), tekst = new TextEncoder();
    const klucz = await s.importKey('raw', tekst.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bity = await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: tekst.encode(String(sol)), iterations: iteracje }, klucz, 256);
    const hmac = await s.importKey('raw', bity, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await s.sign('HMAC', hmac, tekst.encode(`${WERSJA_OFFLINE}|${pracownikId}|${znacznik}`)));
  }
  /* Porównanie bez wczesnego wyjścia — czas nie zdradza, ile znaków się zgadza. */
  function rowneTeksty(a, b) {
    a = String(a); b = String(b);
    let r = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return r === 0;
  }

  /* D78: kto może wysłać zapisy innej osoby zostawione na tym telefonie (kierownik zakładu i administrator — każdego,
     lider UR i kierownik KJ — swojego zespołu, kontrakt stale.zespoly). Tylko podpowiedź dla ekranu — decyduje hub
     (bliźniak: hala.py → blad_przekazania). */
  function mozePrzekazac(rolePrzekazujacego, roleAutora, zespoly) {
    const rp = [].concat(rolePrzekazujacego || []), ra = [].concat(roleAutora || []);
    if (!ra.length || (ra.length === 1 && ra[0] === 'ekran')) return false;
    // Test 19.12 (bliźniak hala.py blad_przekazania): kierownik bez roli admin nie wysyła zapisów Prezesa, Menedżera (admin, decyzja 20.12)
    // ani innego kierownika zakładu.
    if (!rp.includes('admin') && rp.some(r => ROLE_ZAKLADU.includes(r)) && ra.some(r => r === 'prezes' || r === 'kierownik' || r === 'admin')) return false;
    if (rp.some(r => ROLE_ZAKLADU.includes(r))) return true;
    const zakres = new Set();
    for (const r of rp) for (const x of ((zespoly || {})[r] || [])) zakres.add(x);
    return zakres.size > 0 && ra.every(r => zakres.has(r));
  }

  // ---------------------------------------------------------------- czas zakładu

  function ostatniaNiedziela(rok, miesiac) {          // miesiac 1..12, zwraca ms UTC 01:00
    const d = new Date(Date.UTC(rok, miesiac - 1, 31, 1, 0));
    while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() - 1);
    return d.getTime();
  }

  function przesuniecieZakladu(ms) {                  // Europe/Warsaw, reguła UE
    if (!isFinite(ms)) return 3600000;                // NaN dawał nieskończoną pętlę w ostatniaNiedziela
    const rok = new Date(ms).getUTCFullYear();
    const letni = ostatniaNiedziela(rok, 3) <= ms && ms < ostatniaNiedziela(rok, 10);
    return (letni ? 2 : 1) * 3600000;
  }

  /* Pola lokalnej daty zakładu (niezależnie od strefy telefonu). */
  function lokalny(ms) {
    const d = new Date(ms + przesuniecieZakladu(ms));
    return { rok: d.getUTCFullYear(), miesiac: d.getUTCMonth() + 1, dzien: d.getUTCDate(),
             godz: d.getUTCHours(), min: d.getUTCMinutes(), ms: d.getTime() };
  }

  function zLokalnego(rok, miesiac, dzien, godz, min) {  // -> ms UTC
    const naiwny = Date.UTC(rok, miesiac - 1, dzien, godz, min);
    for (const h of [2, 1]) {
      const k = naiwny - h * 3600000;
      if (k + przesuniecieZakladu(k) === naiwny) return k;
    }
    return naiwny - 3600000;
  }

  const ZMIANY_DOMYSLNE = { I: { nazwa: 'Zmiana I', od: '06:00', do: '14:00' },
                            II: { nazwa: 'Zmiana II', od: '14:00', do: '22:00' },
                            III: { nazwa: 'Zmiana III', od: '22:00', do: '06:00' } };

  /* Granice zmiany `z` zaczętej w dniu [r, mi, dz] (czas zakładu jako UTC bez strefy) albo null przy złych godzinach.
     Jedna reguła godziny z hubem (hhmm ↔ _hhmm): zła godzina = zmiana pominięta po obu stronach. */
  function granice(r, mi, dz, z) {
    const m1 = hhmm(z && z.od), m2 = hhmm(z && z.do);
    if (!m1 || !m2) return null;
    const startN = Date.UTC(r, mi - 1, dz, m1[0], m1[1]);
    let koniecN = Date.UTC(r, mi - 1, dz, m2[0], m2[1]);
    if (koniecN <= startN) koniecN += 86400000;
    return { startN, koniecN, m1 };
  }

  function opisZmiany(r, mi, dz, nr, z, g) {
    const e = new Date(g.koniecN);
    return { id: `${r}-${String(mi).padStart(2, '0')}-${String(dz).padStart(2, '0')}/${nr}`, nr, nazwa: z.nazwa || nr,
             od: iso(zLokalnego(r, mi, dz, g.m1[0], g.m1[1])),
             // godziny z e, nie z m2: '24:00' to już 00:00 następnego dnia
             do: iso(zLokalnego(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate(), e.getUTCHours(), e.getUTCMinutes())) };
  }

  /* Zmiana, w której wypada chwila. Z planem zakładu (D95) wynik ma też `planowana` — czy plan tego dnia przewiduje tę zmianę;
     godziny bierze z planu dnia jej startu (to samo id ma zawsze te same od/do). Plan niczego nie blokuje: chwila poza godzinami
     planu dostaje zmianę ze słownika (`planowana: false`), żeby praca dodatkowa dalej się zapisywała. Bez planu wynik jak przed
     D95 (bez pola). Bliźniak: zmiana_dla w gk_czas.py. */
  function zmianaDla(chwila, zmiany, plan) {
    const ms = typeof chwila === 'number' ? chwila : new Date(chwila).getTime();
    const loc = lokalny(ms);
    const lista = zmiany && Object.keys(zmiany).length ? zmiany : ZMIANY_DOMYSLNE;
    const zPlanem = !!plan && Object.keys(plan).length > 0;
    let zapasowa = null;
    for (const nr of Object.keys(lista)) {
      for (const wstecz of [0, 1]) {
        const d = new Date(Date.UTC(loc.rok, loc.miesiac - 1, loc.dzien - wstecz));
        const [r, mi, dz] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
        const data = `${r}-${String(mi).padStart(2, '0')}-${String(dz).padStart(2, '0')}`;
        const zDnia = zPlanem ? zmianyDnia(data, plan, lista)[nr] : lista[nr];
        const g = granice(r, mi, dz, zDnia);
        if (g && g.startN <= loc.ms && loc.ms < g.koniecN) {
          const w = opisZmiany(r, mi, dz, nr, zDnia, g);
          if (zPlanem) w.planowana = zmianyPlanowe(data, plan, lista).includes(nr);
          return w;
        }
        const gb = zPlanem ? granice(r, mi, dz, lista[nr]) : null;
        if (!zapasowa && gb && gb.startN <= loc.ms && loc.ms < gb.koniecN) zapasowa = { r, mi, dz, nr, zDnia, g: granice(r, mi, dz, zDnia) || gb };
      }
    }
    if (!zapasowa) return null;
    const w = opisZmiany(zapasowa.r, zapasowa.mi, zapasowa.dz, zapasowa.nr, zapasowa.zDnia, zapasowa.g);
    w.planowana = false;
    return w;
  }

  /* D104 (właściciel 2026-11-24): dział Magazyn ma własne zmiany (słownik `zmiany_magazyn`, 7–15 / 15–22 / 22–6); reszta zakładu wg `zmiany`.
     Brak wpisów = dział pracuje wg zmian zakładu. Id zmiany działu ma dopisek „@dział”, żeby nie mylić jej ze zmianą zakładu o tym
     samym numerze. Plan zmian zakładu (D95) daje Magazynowi dni pracy i święta, ale nie nadpisuje jego godzin. Bliźniak: hala.py →
     zmiany_dzialu / zmiana_dzialu / plan_bez_godzin. */
  const DZIALY_Z_WLASNYMI_ZMIANAMI = ['magazyn'];
  function zmianyDzialu(slowniki, dzial) {
    if (!DZIALY_Z_WLASNYMI_ZMIANAMI.includes(dzial)) return null;
    const z = slowniki && slowniki['zmiany_' + dzial];
    return z && typeof z === 'object' && Object.keys(z).length ? z : null;
  }
  function planBezGodzin(plan) {
    const w = {};
    for (const [k, v] of Object.entries(plan || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) { const c = Object.assign({}, v); delete c.godziny; w[k] = c; } else w[k] = v;
    }
    return w;
  }
  function zmianaDzialu(chwila, slowniki, dzial) {
    const zm = zmianyDzialu(slowniki, dzial);
    if (!zm) return null;
    const w = zmianaDla(chwila, zm, planBezGodzin(slowniki.plan_zmian));
    return w ? Object.assign({}, w, { id: `${w.id}@${dzial}`, dzial }) : null;
  }
  /* Dział, wg którego zmian pracuje ta osoba: wszystkie jej działy mają własne zmiany i nie ma funkcji zakładu (kierownik, admin…). */
  function dzialZmianOsoby(pracownik, slowniki, dzialyKontraktu) {
    const role = [].concat((pracownik && pracownik.role) || []);
    if (!role.length || role.some(r => ROLE_ZAKLADU.includes(r))) return null;
    const dz = dzialyOsoby(role, dzialyKontraktu);
    return dz.length && dz.every(d => zmianyDzialu(slowniki, d)) ? dz[0] : null;
  }

  // ---------------------------------------------------------------- reduktor (bliźniak hala.py)

  function kluczMapy(regula, dane, meta) {
    const k = regula.klucz;
    const v = k in dane ? dane[k] : meta[k];
    return v === undefined || v === null ? null : String(v);
  }

  const puste = v => v === undefined || v === null || (typeof v === 'string' && !v.trim())
    || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

  /* Reguła „wymagane_jesli” (D31): pole zdarzenia jest wymagane, gdy OBIEKT ma znacznik — kierownik zaznaczył
     „Wymagaj zdjęcia”, więc „zlecenie.wykonane” bez zdjęcia nie przejdzie. Zwraca powód (po polsku, z instrukcją)
     albo null. Hub takie zdarzenie odrzuca, a h.zapisz nie wkłada go nawet do kolejki. Przejście niedozwolone
     (zlecenie anulowane) to dalej zwykły konflikt. „rowne” (skan QR maszyny, 2026-10-13): wartość musi się zgadzać
     z tym polem obiektu (zeskanowana maszyna = maszyna zlecenia), gdy obiekt je ma. D56: „lub_postep” — spełnia też wpis
     z listy postępu obiektu (krok po kroku); „wszystkie” — lista w obiekcie (kilka maszyn), każda musi być zeskanowana.
     Bliźniak: hala.py → brak_wymagan. */
  function brakWymagan(kontrakt, stan, zd) {
    const spec = kontrakt.zdarzenia[zd.typ];
    if (!spec || !spec.wymagane_jesli || !stan) return null;
    if (spec.z && !spec.z.includes(stan.status)) return null;
    const d = stan.dane || {}, dane = zd.dane || {};
    // 1.33.0: „Zamknij z tym, co jest” (pole `niewykonane`) nie wymaga zdjęcia/notatki/skanu całego zlecenia. Bliźniak: hala.py → brak_wymagan.
    if (spec.bez_wymagan_gdy && !puste(dane[spec.bez_wymagan_gdy])) return null;
    const powody = [];
    for (const [pole, w] of Object.entries(spec.wymagane_jesli)) {
      if (d[w.gdy] !== true) continue;
      const wartosci = puste(dane[pole]) ? [] : [dane[pole]];
      if (w.lub_postep) for (const e of d[w.lub_postep] || []) if (e && typeof e === 'object' && !puste(e[pole])) wartosci.push(e[pole]);
      const lista = w.wszystkie ? d[w.wszystkie] : null;
      const potrzebne = Array.isArray(lista) && lista.length ? lista.map(String) : (w.rowne && d[w.rowne] ? [String(d[w.rowne])] : []);
      if (!wartosci.length) { powody.push(w.powod); continue; }
      if (!potrzebne.length) continue;
      const mam = new Set(wartosci.map(x => String(x).trim()));
      const brak = potrzebne.filter(m => !mam.has(m));
      if (brak.length && potrzebne.length === 1) {
        const ost = puste(dane[pole]) ? wartosci[wartosci.length - 1] : dane[pole];
        powody.push(`${w.powod} (zeskanowany kod „${ost}” to inna maszyna)`);
      } else if (brak.length) powody.push(`${w.powod} (brakuje: ${brak.join(', ')})`);
    }
    return powody.join('; ') || null;
  }

  /* 1.48.0 (WZ od magazynu, właściciel 2026-12-17): pozycji zadania `bez_odbioru` (i samej pozycji WZ) nie pomija się — nikt go potem
     nie odbiera. 1.52.0 (właściciel 18.12: „Sam numer nie wystarczy nigdzie”): pozycja z `wymagaj_wz` wymaga zdjęcia (`zdjecia`) albo pliku
     (`zalaczniki`: PDF, skan…); numer WZ jest dodatkiem. Zwraca powód albo null. samNumer — reguła 1.48.0 (przełącznik awaryjny huba
     HALA_WZ_SAM_NUMER=1). Bliźniak: hala.py → blad_wz_pozycji (wektory „wymog_wz”). numerWz — numer tak, jak zapisze go hub: białe znaki
     sklejone, do 40 znaków. */
  const TEKST_BRAK_WZ = 'Dodaj zdjęcie albo plik WZ — sam numer nie wystarczy';
  const TEKST_BEZ_POMINIECIA = 'Tej pozycji nie pomija się — zadanie zamyka się samo, bez odbioru. Dodaj zdjęcie albo plik WZ; gdy się nie da — „Nie mogę” z powodem.';
  const numerWz = v => (typeof v === 'string' ? v.split(/\s+/).filter(Boolean).join(' ').slice(0, 40) : '');
  /* 1.52.0: plik WZ (zdjęcie, PDF, inny) — najwyżej tyle, co hub (hala.py MAKS_PLIK = 15 MB). Obraz rozpoznajemy po typie z przeglądarki
     (tylko do podglądu; hub i tak oddaje plik po jego bajtach). */
  const MAKS_PLIKU_B = 15 * 1024 * 1024;
  const TEKST_ZA_DUZY_PLIK = 'Plik jest za duży — najwyżej 15 MB. Zmniejsz go albo zrób zdjęcie dokumentu.';
  const jestObrazem = typ => /^image\/(jpeg|png|webp|gif)$/i.test(String(typ || ''));
  /* 1.50.0 (dopisek, właściciel 17.12): hub odrzuca zadanie zmianowe INNEJ zmiany tego samego dnia na tym samym koncie (ktoś
     pracuje na cudzym koncie, bo telefon zostaje zalogowany 16 h). Bliźniak: hala.py → KOD_INNEJ_ZMIANY, TEKST_INNEJ_ZMIANY.
     Klient pokazuje komunikat (zdarzenie 'inne_konto', okno w konto.js) i wylogowuje. */
  const KOD_INNEJ_ZMIANY = 'inna_zmiana_to_samo_konto';
  /* D113 (właściciel 18.12): konto samego Magazynu pracuje tylko na swojej zmianie (Lider na I, konto magazynierów na II i III). Hub odmawia
     logowania (403) i kończy sesję z końcem zmiany (401) z tym kodem i czytelnym tekstem — ekran logowania pokazuje tekst huba,
     kolejka zapisów zostaje w telefonie. Bliźniak: hala.py → KOD_POZA_ZMIANA_MAGAZYNU. */
  const KOD_POZA_ZMIANA_MAGAZYNU = 'poza_zmiana_magazynu';

  /* 1.51.0 (właściciel 17.12 ~20:45): „Nie mogę” — najpierw rodzaj z listy (stale.powody_nie_moge; bez kontraktu lista niżej), potem opis.
     Niezbyt restrykcyjnie: odrzucamy tylko oczywiste śmieci — mniej niż 10 liter, mniej niż 2 różne słowa, same „ok”/„nie wiem”/„brak”,
     ten sam znak w kółko, przepisana nazwa rodzaju. „brak folii na magazynie” przechodzi. Bliźniak: hala.py → blad_powodu_nie_moge
     (wektory wektory-reduktora.json → powod_nie_moge). Hub odrzuca śmieci z kodem KOD_POWODU_NIE_MOGE tylko w zapisach z rodzajem. */
  const POWODY_NIE_MOGE = [
    { kod: 'brak_materialu', nazwa: 'Brak materiału' }, { kod: 'awaria', nazwa: 'Awaria maszyny lub narzędzia' },
    { kod: 'pilniejsze', nazwa: 'Pilniejsze zadanie od przełożonego' }, { kod: 'brak_ludzi', nazwa: 'Brak ludzi na zmianie' },
    { kod: 'inny', nazwa: 'Inny powód' }];
  const KOD_POWODU_NIE_MOGE = 'powod_nie_moge';
  const PODPOWIEDZ_NIE_MOGE = 'Napisz krótko, co przeszkodziło — np. „brak folii stretch, czekam na dostawę”.';
  const BRAK_RODZAJU_NIE_MOGE = 'Wybierz z listy, co przeszkodziło.';
  const SLOWA_PUSTE_NIE_MOGE = new Set(['ok', 'okej', 'oki', 'nie', 'tak', 'brak', 'wiem', 'x', 'xx', 'xxx', 'nic', 'bo', 'jest', 'no', 'to']);
  const slowaPowodu = t => (String(t || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(x => /\p{L}/u.test(x));
  function bladPowoduNieMoge(rodzaj, opis, powody) {
    const lista = Array.isArray(powody) && powody.length ? powody : POWODY_NIE_MOGE;
    const r = lista.find(p => p && p.kod === rodzaj);
    if (!r) return BRAK_RODZAJU_NIE_MOGE;
    const slowa = slowaPowodu(opis), litery = String(opis || '').toLowerCase().match(/\p{L}/gu) || [];
    const rozne = new Set(slowa), nazwy = new Set(lista.map(p => slowaPowodu(p && p.nazwa).join(' ')));
    if (litery.length < 10 || rozne.size < 2 || new Set(litery).size < 3 || [...rozne].every(x => SLOWA_PUSTE_NIE_MOGE.has(x))
        || nazwy.has(slowa.join(' '))) return PODPOWIEDZ_NIE_MOGE;
    return null;
  }
  const nazwaPowoduNieMoge = (kod, powody) => ((Array.isArray(powody) && powody.length ? powody : POWODY_NIE_MOGE).find(p => p && p.kod === kod) || {}).nazwa || '';
  const TEKST_INNEJ_ZMIANY = 'Zaloguj się na swoje konto.';
  /* czas, granica (1.53.0, „przyjąć stare”): zapis zrobiony przed granicą (pierwszy start wersji huba z wymogiem pliku) przechodzi też
     z samym numerem — reguła 1.48.0. Bliźniak: hala.py → blad_wz_pozycji(…, czas, granica). */
  function bladWzPozycji(p, typ, dane, bezOdbioru, samNumer, czas, granica) {
    const q = p || {}, d = dane || {};
    if (typ === 'zlecenie.pozycja_pominieta' && (bezOdbioru === true || q.wymagaj_wz === true)) return TEKST_BEZ_POMINIECIA;
    let sam = samNumer;
    if (sam === undefined || sam === null) {
      const c = Date.parse(czas), g = Date.parse(granica);
      sam = !isNaN(c) && !isNaN(g) && c < g;
    }
    if (typ === 'zlecenie.pozycja_wykonana' && q.wymagaj_wz === true && puste(d.zdjecia) && puste(d.zalaczniki)
        && !(sam === true && !puste(d.numer_wz))) return TEKST_BRAK_WZ;
    return null;
  }
  /* 1.53.0 (właściciel 18.12): „Zrobione” zadania z `wymagaj_wz` („Załaduj auto — Trasa nr … · transport wewnętrzny”) wymaga pliku WZ —
     zdjęcia (`wz_zdjecia`) albo innego pliku (`zalaczniki`); numer nieobowiązkowy; zdjęcie ładunku (`zdjecia`) osobno. „Zamknij z tym,
     co jest” (`niewykonane`) — bez wymogu. Bliźniak: hala.py → blad_wz_zadania (wektory „wymog_wz_zadania”). */
  const TEKST_BRAK_WZ_ZADANIA = 'Dodaj zdjęcie albo plik WZ — to transport wewnętrzny, magazyn dołącza WZ';
  function bladWzZadania(zadanie, typ, dane) {
    const q = zadanie || {}, d = dane || {};
    if (typ === 'zlecenie.wykonane' && q.wymagaj_wz === true && puste(d.niewykonane) && puste(d.wz_zdjecia) && puste(d.zalaczniki)) return TEKST_BRAK_WZ_ZADANIA;
    return null;
  }

  /* Pole `uwaga` zdarzenia niesie dwie różne rzeczy: konflikt (hub zapisał fakt, ale stan się NIE zmienił) albo
     niewiarygodny czas telefonu (stan się zmienił, tylko z czasem huba — etap 1). Konflikt idzie w uwadze pierwszy,
     więc sama uwaga o czasie to dokładnie UWAGA_CZASU. Powiadomienia (UR, push w hubie) milkną tylko przy konflikcie.
     Bliźniak: hala.py → jest_konflikt. */
  const UWAGA_CZASU = 'czas telefonu niewiarygodny — przyjęto czas huba';
  // D78: zapis z kolejki po długiej przerwie przyjęty z czasem z telefonu (telefon znał przesunięcie zegara) — też nie konflikt.
  const UWAGA_PO_PRZERWIE = 'zapis z telefonu po długiej przerwie — czas z telefonu';
  const jestKonflikt = uwaga => !!uwaga && uwaga !== UWAGA_CZASU && uwaga !== UWAGA_PO_PRZERWIE;

  /* Kontrakt 1.41.0, reguła `mapa.zachowaj_pierwsze`: pozycja checklisty zrobiona drugi raz NIE podmienia pierwszego dowodu.
     Zostaje pierwszy wpis; z nowego dochodzą tylko brakujące pola, zdjęcia (suma bez powtórek) i `pilne` (wystarczy jedno „tak”).
     Bliźniak: hala.py → scal_wpis_mapy. */
  function scalWpisMapy(stary, nowy) {
    const wynik = kopia(stary);
    for (const [p, v] of Object.entries(nowy)) {
      if (p === 'autor' || p === 'czas' || p === 'zdarzenie') continue;
      if (p === 'pilne') {
        if (v === true && wynik.pilne !== true) {      // pilne_czas / pilne_uwagi: patrz hala.py → scal_wpis_mapy
          wynik.pilne = true;
          if (nowy.czas) wynik.pilne_czas = nowy.czas;
          if (!puste(nowy.uwagi)) wynik.pilne_uwagi = nowy.uwagi;
        }
      }
      else if (p === 'zdjecia' || p === 'zalaczniki') {          // 1.52.0: pliki WZ (zalaczniki) — suma jak zdjęcia
        if (Array.isArray(v)) {
          const obecne = Array.isArray(wynik[p]) ? wynik[p] : [];
          wynik[p] = obecne.concat(v.filter(x => !obecne.some(o => JSON.stringify(o) === JSON.stringify(x))));
        }
      } else if (puste(wynik[p]) && !puste(v)) wynik[p] = kopia(v);
    }
    return wynik;
  }

  function zastosuj(kontrakt, stan, zd) {
    const spec = kontrakt.zdarzenia[zd.typ];
    if (!spec) return [stan, `nieznany typ zdarzenia '${zd.typ}'`];
    const ob = kontrakt.obiekty[spec.obiekt];
    const tworzy = spec.tworzy === undefined ? false : spec.tworzy;
    const nowy = !stan;
    if (nowy) {
      if (tworzy !== true && tworzy !== 'auto') return [null, 'brak obiektu — zdarzenie zapisane, stan bez zmian'];
      stan = { typ: spec.obiekt, id: zd.obiekt, status: null, linia: null, utworzono: zd.czas, dane: {} };
    } else {
      if (tworzy === true) return [stan, 'obiekt już istnieje — zdarzenie zapisane, stan bez zmian'];
      if (spec.z && !spec.z.includes(stan.status))
        return [stan, `niedozwolone przejście ze statusu '${stan.status}' — zdarzenie zapisane, stan bez zmian`];
      // Etap 6c: status docelowy podaje zdarzenie (zlecenie.cofniete → `do`); spoza listy to konflikt. Bliźniak: hala.py → zastosuj.
      if (spec.na_z_danych && !spec.na_z_danych.dozwolone.includes((zd.dane || {})[spec.na_z_danych.pole]))
        return [stan, `niedozwolony status docelowy '${(zd.dane || {})[spec.na_z_danych.pole]}' — zdarzenie zapisane, stan bez zmian`];
      // D56: zaliczenie czynnością (hub, z dowodem) — czynność JEST wykonaniem, wymagania nie wracają. Bliźniak: hala.py.
      const automat = zd.aplikacja === 'hub' && !!((zd.dane || {}).dowod);
      const brak = automat ? null : brakWymagan(kontrakt, stan, zd);
      if (brak) return [stan, brak];
    }
    const s = kopia(stan);
    const d = s.dane;
    const dane = zd.dane || {};
    const meta = { czas: zd.czas, autor: zd.autor, aplikacja: zd.aplikacja,
                   czas_serwera: zd.czas_serwera === undefined ? null : zd.czas_serwera, zdarzenie: zd.id };
    if (nowy) for (const [cel, zr] of Object.entries(spec.kopiuj || {})) if (zr in dane) d[cel] = kopia(dane[zr]);
    let scal = spec.scal || [];
    if (Array.isArray(scal)) scal = Object.fromEntries(scal.map(k => [k, k]));
    for (const [cel, zr] of Object.entries(scal)) {
      if (zr === '@dane') d[cel] = kopia(dane);
      else if (zr in dane) d[cel] = kopia(dane[zr]);
    }
    for (const [cel, zr] of Object.entries(spec.znaczniki || {})) d[cel] = meta[zr] === undefined ? null : meta[zr];
    for (const [cel, zr] of Object.entries(spec.znaczniki_pierwsze || {}))
      if (d[cel] === undefined || d[cel] === null) d[cel] = meta[zr] === undefined ? null : meta[zr];
    for (const [pole, pola] of Object.entries(spec.dopisz || {})) {
      const wpis = {};
      for (const p of pola) if (p in dane) wpis[p] = kopia(dane[p]);
      Object.assign(wpis, { autor: meta.autor, czas: meta.czas, zdarzenie: meta.zdarzenie });
      (d[pole] = d[pole] || []).push(wpis);
      const maks = (spec.dopisz_maks || {})[pole];      // 1.28.0: tylko N ostatnich wpisów. Bliźniak: hala.py → zastosuj.
      if (Number.isInteger(maks) && maks > 0 && d[pole].length > maks) d[pole] = d[pole].slice(-maks);
    }
    if (spec.mapa) {
      const k = kluczMapy(spec.mapa, dane, meta);
      if (k !== null) {
        const wpis = {};
        for (const p of spec.mapa.pola || []) if (p in dane) wpis[p] = kopia(dane[p]);
        Object.assign(wpis, { autor: meta.autor, czas: meta.czas, zdarzenie: meta.zdarzenie });
        const stary = spec.mapa.zachowaj_pierwsze && d[spec.mapa.pole] ? d[spec.mapa.pole][k] : null;
        (d[spec.mapa.pole] = d[spec.mapa.pole] || {})[k] = stary && typeof stary === 'object' ? scalWpisMapy(stary, wpis) : wpis;   // 1.41.0
      }
    }
    if (spec.usun_z_mapy) {
      const k = kluczMapy(spec.usun_z_mapy, dane, meta);
      const m = d[spec.usun_z_mapy.pole];
      if (k !== null && m && typeof m === 'object' && !Array.isArray(m)) delete m[k];
    }
    // D87: dalsze mapy (zwrot pozycji czyści też „pominięte” i „odebrane”). Bliźniak: hala.py → zastosuj.
    for (const r of spec.usun_tez || []) {
      const k = kluczMapy(r, dane, meta);
      const m = d[r.pole];
      if (k !== null && m && typeof m === 'object' && !Array.isArray(m)) delete m[k];
    }
    for (const pole of spec.zeruj || []) delete d[pole];
    if (spec.zeruj_wg) for (const pole of spec.zeruj_wg.mapa[dane[spec.zeruj_wg.pole]] || []) delete d[pole];
    if (spec.na_z_danych) s.status = dane[spec.na_z_danych.pole];
    else if (spec.na && (spec.na_gdy_z === undefined || spec.na_gdy_z.includes(stan.status))) s.status = spec.na;   // 1.29.0: `na_gdy_z`
    if (s.status === null) s.status = Object.keys(ob.statusy)[0];
    if (nowy && typeof dane.linia === 'string') s.linia = dane.linia;     // linię ustala zdarzenie tworzące
    s.zmieniono = zd.czas;
    s.seq = zd.seq === undefined ? null : zd.seq;
    s.aktywny = !(ob.koncowe || []).includes(s.status);
    return [s, null];
  }

  // ---------------------------------------------------------------- reguły wspólne dla aplikacji

  /* Szablon checklisty dla linii i zmiany: najpierw dopasowany wprost, potem ogólny. */
  function szablonDla(slowniki, linia, nrZmiany) {
    const wszystkie = Object.entries((slowniki || {}).szablony_checklist || {});
    const pasuje = ([, s]) => (!s.linie || !s.linie.length || s.linie.includes(linia)) &&
                              (!s.zmiany || !s.zmiany.length || s.zmiany.includes(nrZmiany));
    const ocena = ([, s]) => (s.linie && s.linie.length ? 2 : 0) + (s.zmiany && s.zmiany.length ? 1 : 0);
    const kandydaci = wszystkie.filter(pasuje).sort((a, b) => ocena(b) - ocena(a));
    return kandydaci.length ? { kod: kandydaci[0][0], ...kandydaci[0][1] } : null;
  }

  /* Migawka pozycji z bezwzględnymi terminami — idzie w zdarzeniu zmiana.rozpoczeta.
     termin_min liczymy na zegarze zakładu (22:00 + 465 min = 05:45), a nie w minutach rzeczywistych: w nocy zmiany czasu
     zmiana III trwa 7 h (wiosna) albo 9 h (jesień), a minuty rzeczywiste dawały „Przekazanie zmiany” godzinę po końcu
     zmiany (wiosna) albo godzinę za wcześnie (jesień). Termin nigdy nie wypada po końcu zmiany (zmiana.do). */
  function pozycjeZSzablonu(szablon, zmiana) {
    if (!szablon || !zmiana) return [];
    const start = Date.parse(zmiana.od), koniec = Date.parse(zmiana.do);
    const l = lokalny(start);
    return (szablon.pozycje || []).map(p => {
      let t = zLokalnego(l.rok, l.miesiac, l.dzien, l.godz, l.min + (p.termin_min || 0));
      if (!isNaN(koniec) && t > koniec) t = koniec;
      return { id: p.id, nazwa: p.nazwa, typ: p.typ || 'zadanie', wymaga_qr: !!p.wymaga_qr, cel: p.cel || null, termin: iso(t) };
    });
  }

  /* Kolor kafelka / paska lidera. JEDNA definicja dla Lidera i Panelu:
       czerwony — jest pozycja po terminie, niewykonana i niepominięta,
       żółty    — termin którejś pozycji wypada w ciągu progZoltyMin minut,
       zielony  — reszta,
       szary    — brak pozycji (lider nie otworzył zmiany i nie ma szablonu).  */
  function kolorChecklisty(zmianaLinii, teraz, progZoltyMin) {
    const tms = typeof teraz === 'number' ? teraz : Date.now();
    const prog = (progZoltyMin === undefined ? 30 : progZoltyMin) * 60000;
    const d = (zmianaLinii && zmianaLinii.dane) || {};
    const pozycje = d.pozycje || [];
    const wyk = d.wykonane || {}, pom = d.pominiete || {};
    const wynik = { kolor: 'szary', zrobione: 0, wszystkie: pozycje.length, opoznione: [], bliskie: [], najblizsza: null };
    if (!pozycje.length) return wynik;
    for (const p of pozycje) {
      if (wyk[p.id] || pom[p.id]) { wynik.zrobione++; continue; }
      const t = Date.parse(p.termin);
      if (t < tms) wynik.opoznione.push(p);
      else {
        if (t - tms <= prog) wynik.bliskie.push(p);
        if (!wynik.najblizsza || t < Date.parse(wynik.najblizsza.termin)) wynik.najblizsza = p;
      }
    }
    wynik.kolor = wynik.opoznione.length ? 'czerwony' : wynik.bliskie.length ? 'zolty' : 'zielony';
    return wynik;
  }

  /* ---------------------------------------------------------------- D67: checklista = zlecenie z pozycjami

     Właściciel 2026-10-14: „W zleceniach ma być jeden rodzaj checklist — dla lidera nie musi być osobnej”. Checklista
     to zlecenie stałe z pozycjami; hub robi z niej na każdą zmianę JEDNO zlecenie z pozycjami (godziny tej zmiany).
     Ekrany, które liczyły checklistę lidera ze zmiany na linii (kolor kafelka w Panelu, pasek i lista w Liderze, raport
     zmiany), dostają ten sam kształt co dawniej — { dane: { pozycje, wykonane, pominiete } } — złożony ze zleceń. */
  const TYP_CZYNNOSCI = { obsada: 'obsada', obchod: 'obchod', proba: 'proba', bhp: 'bhp', przekazanie: 'przekazanie', przeglad: 'zadanie' };

  /* Zlecenie należy do zmiany: zadanie zmianowe kończy się z nią (wazne_do = koniec zmiany); ręczne albo raz dziennie —
     zlecone w trakcie tej zmiany. */
  function zlecenieZmiany(d, zmiana) {
    const start = Date.parse(zmiana.od), koniec = Date.parse(zmiana.do);
    const wd = Date.parse(d.wazne_do), czas = Date.parse(d.czas_zlecenia);
    return !isNaN(wd) ? Math.abs(wd - koniec) < 60000 : (!isNaN(czas) && czas >= start && czas < koniec);
  }

  /* Kto wykonuje listę (właściciel 11.12: „przyjęcie mnie nie interesuje, tylko wykonywanie zadań i kto to robi”) — karta listy w Panelu
     i w GK Produkcja. Osoby z odhaczeń i pominięć pozycji (wykonane/pominiete[pozycja].autor) i z oddania całości (wykonal); wpisy
     bez znanej osoby (automat huba) się nie liczą. Najpierw ten, kto robił ostatnio; godzina = ostatnia czynność (czas zakładu).
     lista — wynik checklistaZmiany albo { zlecenia }. → { stan: null | 'brak' | 'w-toku' | 'zrobione', osoby: [nazwy], tekst }. */
  function wykonawcyListy(lista, pracownicy) {
    const zl = (lista && lista.zlecenia) || [];
    if (!zl.length) return { stan: null, osoby: [], tekst: '' };
    const znani = new Map((pracownicy || []).filter(p => p && p.id).map(p => [p.id, p.nazwa || p.id]));
    const ostatnio = new Map();
    const dopisz = (autor, czas) => {
      if (!znani.has(autor)) return;
      const t = Date.parse(czas) || 0;
      if (!ostatnio.has(autor) || ostatnio.get(autor) < t) ostatnio.set(autor, t);
    };
    for (const z of zl) {
      const d = (z && z.dane) || {};
      for (const w of [].concat(Object.values(d.wykonane || {}), Object.values(d.pominiete || {}))) if (w && typeof w === 'object') dopisz(w.autor, w.czas);
      if (d.wykonal) dopisz(d.wykonal, d.czas_wykonania);
    }
    if (!ostatnio.size) return { stan: 'brak', osoby: [], tekst: 'Nikt jeszcze nie zaczął' };
    const kolejno = [...ostatnio].sort((a, b) => b[1] - a[1]);
    const osoby = kolejno.map(([id]) => znani.get(id));
    const t = kolejno[0][1], l = t ? lokalny(t) : null;
    const godz = l ? ` · ${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}` : '';
    const imiona = osoby.length > 3 ? `${osoby.slice(0, 3).join(', ')} i ${osoby.length - 3} inne` : osoby.join(', ');
    const zrobione = zl.every(z => z && !['nowe', 'przyjete'].includes(z.status));
    return { stan: zrobione ? 'zrobione' : 'w-toku', osoby,
             tekst: `${zrobione ? 'Zrobione przez' : osoby.length > 1 ? 'Wykonują' : 'Wykonuje'}: ${imiona}${godz}` };
  }

  /* Checklisty działu na linii i zmianie złożone w jedną listę pozycji. Id pozycji = „<id zlecenia>|<id pozycji>”
     (kilka checklist naraz nie miesza odhaczeń); mapa → { zlecenie, pozycja } do zapisu. typ jak w dawnej checkliście
     lidera (obsada, obchod, proba, bhp, przekazanie, zadanie) — ekrany Lidera rysują ikony i formularze po nim. */
  function checklistaZmiany(zlecenia, linia, zmiana, dzial, osoba) {
    const dz = dzial || 'produkcja';
    const wynik = { dane: { pozycje: [], wykonane: {}, pominiete: {} }, zlecenia: [], mapa: {} };
    if (!zmiana) return wynik;
    for (const z of zlecenia || []) {
      const d = (z && z.dane) || {};
      if (!Array.isArray(d.pozycje) || !d.pozycje.length || d.dzial !== dz) continue;
      if (z.status === 'anulowane' || z.status === 'zaplanowane' || z.status === 'odrzucone') continue;      // „Nie mogę” nie czerwieni zmiany
      if (d.linia && linia && d.linia !== linia) continue;
      // `osoba` (id) — ekran „Moja zmiana”: zlecenie przydzielone KOMUŚ INNEMU nie jest moją pracą (nie liczy się do postępu
      // i spóźnień, a serwer i tak odrzuciłby odhaczenie). Bez `osoba` (Panel, kierownik, admin) — wszystkie, jak dotąd.
      if (osoba && d.wykonawca && d.wykonawca !== osoba) continue;
      if (!zlecenieZmiany(d, zmiana)) continue;
      wynik.zlecenia.push(z);
      for (const p of d.pozycje) {
        if (!p || !p.id) continue;
        const id = `${z.id}|${p.id}`;
        wynik.mapa[id] = { zlecenie: z.id, pozycja: p.id };
        wynik.dane.pozycje.push({ id, nazwa: p.nazwa || '', typ: TYP_CZYNNOSCI[p.czynnosc] || 'zadanie', czynnosc: p.czynnosc || null,
                                  termin: p.termin || d.termin || d.wazne_do || zmiana.do,
                                  wymaga_qr: !!(p.wymagaj_skanu || p.czynnosc === 'obchod'),
                                  cel: maszynyPozycji(p).length === 1 ? maszynyPozycji(p)[0] : (p.maszyna || null),
                                  maszyna: p.maszyna || null, maszyny: maszynyPozycji(p), skany: skanyPozycji(d, p.id),
                                  wymagaj_zdjecia: !!p.wymagaj_zdjecia, wymagaj_notatki: !!p.wymagaj_notatki,
                                  wymagaj_skanu: !!p.wymagaj_skanu, wymagaj_rcp: !!p.wymagaj_rcp, wymagaj_wz: !!p.wymagaj_wz, od: p.od || d.od || null, opis: p.opis || '', zlecenie: z.id, pozycja: p.id });
        if ((d.wykonane || {})[p.id]) wynik.dane.wykonane[id] = d.wykonane[p.id];
        if ((d.pominiete || {})[p.id]) wynik.dane.pominiete[id] = d.pominiete[p.id];
        // D87: pozycja zwrócona przez kierownika (nie zrobiona, z powodem) — lider widzi, DLACZEGO wróciła. Klucz tylko, gdy jest zwrot.
        const zw = (d.pozycje_zwrocone || {})[p.id];
        if (zw && !(d.wykonane || {})[p.id] && !(d.pominiete || {})[p.id]) (wynik.dane.zwrocone = wynik.dane.zwrocone || {})[id] = zw;
      }
    }
    wynik.dane.pozycje.sort((a, b) => (Date.parse(a.termin) || 0) - (Date.parse(b.termin) || 0));
    return wynik;
  }

  /* Maszyny pozycji checklisty: lista `maszyny` (kilka), inaczej jedna `maszyna` (bliźniak hala.py → maszyny_pozycji). */
  function maszynyPozycji(p) {
    if (p && Array.isArray(p.maszyny) && p.maszyny.length) return p.maszyny.filter(x => typeof x === 'string' && x);
    return p && typeof p.maszyna === 'string' && p.maszyna ? [p.maszyna] : [];
  }
  /* Maszyny pozycji już zeskanowane: kroki postępu zlecenia z jej id (zlecenie.postep, pole `pozycja`). */
  function skanyPozycji(d, idPozycji) {
    return [...new Set(((d && d.postep) || []).filter(e => e && e.pozycja === idPozycji && e.skan).map(e => String(e.skan).trim()))];
  }

  /* Pozycje zlecenia stałego → pozycje zlecenia z godzinami od startu (bliźniak hala.py → pozycje_wystapienia; Panel
     „Zleć teraz” przy checkliście ręcznej). Minuty na zegarze zakładu, nigdy po granicy (koniec zmiany / termin). */
  function pozycjeWystapienia(pozycje, startIso, granicaIso) {
    const start = Date.parse(startIso), granica = Date.parse(granicaIso);
    return (pozycje || []).filter(p => p && p.id).map(p => {
      const q = { id: p.id, nazwa: String(p.nazwa || '').trim() };
      for (const k of ['czynnosc', 'maszyna', 'opis']) if (p[k]) q[k] = p[k];
      const wiele = maszynyPozycji(p);                  // kilka maszyn: lista; jedna zostaje w polu „maszyna” (bliźniak hala.py)
      if (wiele.length > 1) { q.maszyny = wiele; delete q.maszyna; } else if (wiele.length) q.maszyna = wiele[0];
      for (const k of ['wymagaj_zdjecia', 'wymagaj_notatki', 'wymagaj_skanu', 'wymagaj_rcp']) if (p[k] === true) q[k] = true;
      if (!isNaN(start) && Number.isInteger(p.minuty)) {
        const l = lokalny(start);
        let t = zLokalnego(l.rok, l.miesiac, l.dzien, l.godz, l.min + p.minuty);
        if (!isNaN(granica) && t > granica) t = granica;
        q.termin = iso(t);
      }
      // Okno „od–do” (2026-10-26, bliźniak hala.py): pozycja do zrobienia dopiero od tej godziny (minuty od startu).
      if (!isNaN(start) && Number.isInteger(p.od_minuty)) {
        const l = lokalny(start);
        const o = zLokalnego(l.rok, l.miesiac, l.dzien, l.godz, l.min + p.od_minuty);
        const granice = [Date.parse(q.termin), granica].filter(x => !isNaN(x));
        if (!granice.length || o < Math.min(...granice)) q.od = iso(o);
      }
      return q;
    });
  }

  /* Postęp checklisty w zleceniu (karta zlecenia, Panel, Zadania): ile pozycji wykonanych albo pominiętych. */
  function postepPozycji(d) {
    const pozycje = ((d && d.pozycje) || []).filter(p => p && p.id);
    const gotowe = pozycje.filter(p => ((d.wykonane || {})[p.id]) || ((d.pominiete || {})[p.id])).length;
    return { gotowe, wszystkie: pozycje.length, pelne: !!pozycje.length && gotowe === pozycje.length };
  }

  /* D88 (właściciel 2026-11-17): zlecenie ZMIANOWE (ma `wazne_do` = koniec zmiany) odbiera kierownik tylko w trakcie zmiany i przez
     karencję (domyślnie 15 min — stale.odbior_zmianowych.karencja_min) po jej końcu; potem serwer zatwierdza je sam, a odbiór
     i zwrot odrzuca. Zwraca ms końca odbioru albo null (zlecenie nie jest zmianowe — odbiera się bez ograniczenia czasu).
     Bliźniak: hala.py → koniec_odbioru_zmianowego (wektory odbior_zmianowych). */
  const KARENCJA_ODBIORU_MIN = 15;
  function karencjaOdbioru(stale) {
    const k = ((stale || {}).odbior_zmianowych || {}).karencja_min;
    return typeof k === 'number' && isFinite(k) && k >= 0 ? k : KARENCJA_ODBIORU_MIN;
  }
  function koniecOdbioru(dane, karencjaMin) {
    const w = Date.parse((dane || {}).wazne_do);
    return isNaN(w) ? null : w + (karencjaMin === undefined ? KARENCJA_ODBIORU_MIN : karencjaMin) * 60000;
  }
  /* D88 (decyzja właściciela 2026-11-18): ZWROT (całego zlecenia i pozycji) zlecenia zmianowego tylko do końca zmiany (`wazne_do`),
     bez karencji — w karencji można tylko odbierać. Zwraca ms końca zwrotu albo null (nie zmianowe). Panel: zwrot możliwy, gdy
     teraz < koniecZwrotu(dane). Bliźniak: hala.py → koniec_zwrotu_zmianowego (wektory zwrot_zmianowych). */
  function koniecZwrotu(dane) {
    const w = Date.parse((dane || {}).wazne_do);
    return isNaN(w) ? null : w;
  }

  /* 1.33.0 (właściciel 2026-11-20): „Jeśli ktoś nie skończył całej checklisty i jego zmiana się kończy, powinien dostać zapytanie:
     zamknąć zmianę?” Na `stale.zamkniecie_zmiany.pytanie_min` (15) minut przed końcem zmiany osoba, która PRZYJĘŁA checklistę zmianową
     z niedokończonymi pozycjami, dostaje pytanie. „Zamknij z tym, co jest” = zlecenie.wykonane z polem `niewykonane` (hub sam wylicza
     listę i pilnuje osoby oraz okna czasu). Bliźniaki: hala.py → pytanie_zamkniecia_min, pozycje_bez_wykonania, okno_zamkniecia_zmiany. */
  const PYTANIE_ZAMKNIECIA_MIN = 15;
  function minutyPytaniaZamkniecia(stale) {
    const m = ((stale || {}).zamkniecie_zmiany || {}).pytanie_min;
    return typeof m === 'number' && isFinite(m) && m >= 1 ? Math.floor(m) : PYTANIE_ZAMKNIECIA_MIN;
  }
  function pozycjeBezWykonania(d) {
    d = d || {};
    const wyk = d.wykonane || {}, pom = d.pominiete || {};
    return ((d.pozycje) || []).filter(p => p && p.id && !wyk[p.id] && !pom[p.id]).map(p => p.id);
  }
  function oknoZamknieciaZmiany(zlecenie, teraz, minuty) {
    const z = zlecenie || {}, d = z.dane || {};
    if (z.status !== 'przyjete' || !d.przyjal || !pozycjeBezWykonania(d).length) return false;
    const koniec = Date.parse(d.wazne_do);
    const m = (minuty === undefined ? PYTANIE_ZAMKNIECIA_MIN : minuty) * 60000;
    return !isNaN(koniec) && typeof teraz === 'number' && koniec - m <= teraz && teraz < koniec;
  }

  /* D87 (właściciel 2026-11-17): odbiór oddanej checklisty pozycja po pozycji. Stan zlecenia ma mapy `pozycje_odebrane`
     (zlecenie.pozycja_odebrana) i `pozycje_zwrocone` (zlecenie.pozycja_zwrocona — pozycja z powodem, którą dział ma poprawić).
     Pozycja jest ODEBRANA, gdy jest zrobiona (wykonana albo pominięta) i ma wpis odbioru nie starszy niż jej wykonanie —
     odhaczenie po odbiorze (dział cofnął i zrobił jeszcze raz) unieważnia odbiór, więc zlecenie nie zamknie się za plecami
     kierownika. ZWRÓCONA = nie jest zrobiona, a ma wpis zwrotu (czeka na poprawkę działu); `poprawiona` = zrobiona po zwrocie.
     Brak nowych map (stare zlecenia) = nic nie odebrane, nic nie zwrócone — jak dotąd. Bliźniak: hala.py → odbior_pozycji.
     Zwraca { wszystkie, odebrane, doOdbioru: [id…] (zrobione, jeszcze nie odebrane), zwrocone: [id…], pelne, pozycje: {id: {…}} }. */
  /* 1.29.0 (decyzja właściciela 2026-11-18): odbiór i zwrot POJEDYNCZEJ pozycji także w otwartej checkliście (nowe, przyjęte) — nie
     tylko po oddaniu („wykonane”). Pozycja musi być zrobiona (wykonana albo pominięta). Odbiór nie zmienia statusu; zwrot pozycji
     w otwartej checkliście cofa wykonanie tej pozycji i zostawia status (zmienia go tylko zwrot z „wykonane” → „nowe”).
     Zamknięcie zlecenia po ostatniej odebranej pozycji — dalej tylko ze statusu „wykonane”. Bliźniak: hala.py → blad_odbioru_pozycji. */
  const STATUSY_ODBIORU_POZYCJI = ['nowe', 'przyjete', 'wykonane'];
  function mozeOdbieracPozycje(zlecenie) {
    const z = zlecenie || {}, d = z.dane || {};
    return STATUSY_ODBIORU_POZYCJI.includes(z.status) && Array.isArray(d.pozycje) && d.pozycje.length > 0;
  }
  function odbiorPozycji(d) {
    d = d || {};
    const ode = d.pozycje_odebrane || {}, zwr = d.pozycje_zwrocone || {};
    const wynik = { wszystkie: 0, odebrane: 0, doOdbioru: [], zwrocone: [], pelne: false, pozycje: {} };
    const wczesniej = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return !isNaN(x) && !isNaN(y) && x < y; };
    for (const p of ((d.pozycje) || [])) {
      if (!p || !p.id) continue;
      const zr = (d.wykonane || {})[p.id] || (d.pominiete || {})[p.id] || null;
      const o = ode[p.id] || null, w = zwr[p.id] || null;
      const odebrana = !!zr && !!o && !wczesniej(o.czas, zr.czas);
      const zwrocona = !zr && !!w;
      const poprawiona = !!zr && !!w && !wczesniej(zr.czas, w.czas);
      wynik.wszystkie += 1;
      if (odebrana) wynik.odebrane += 1; else if (zr) wynik.doOdbioru.push(p.id);
      if (zwrocona) wynik.zwrocone.push(p.id);
      wynik.pozycje[p.id] = { zrobiona: !!zr, odebrana, zwrocona, poprawiona, odbior: odebrana ? o : null, zwrot: w };
    }
    wynik.pelne = wynik.wszystkie > 0 && wynik.odebrane === wynik.wszystkie;
    return wynik;
  }

  /* Czasy awarii (ms). Przestój: od zgłoszenia do potwierdzenia lidera, 24/7 bez
     przerw. Naprawa (MTTR): od zgłoszenia do zakończenia przez UR. Reakcja: do przyjęcia. */
  function przestojMs(awaria, teraz) {
    const d = (awaria && awaria.dane) || {};
    if (!d.czas_zgloszenia) return null;
    const koniec = d.czas_potwierdzenia || d.czas_anulowania;
    return (koniec ? Date.parse(koniec) : (teraz || Date.now())) - Date.parse(d.czas_zgloszenia);
  }
  function czasNaprawyMs(awaria) {
    const d = (awaria && awaria.dane) || {};
    return d.czas_zgloszenia && d.czas_zakonczenia_ur ? Date.parse(d.czas_zakonczenia_ur) - Date.parse(d.czas_zgloszenia) : null;
  }
  function czasReakcjiMs(awaria) {
    const d = (awaria && awaria.dane) || {};
    return d.czas_zgloszenia && d.czas_przyjecia ? Date.parse(d.czas_przyjecia) - Date.parse(d.czas_zgloszenia) : null;
  }

  /* ---------------------------------------------------------------- wskaźniki awarii (etap 3, D37)

     JEDNE liczby na każdym ekranie: Panel (Wskaźniki), UR (KPI w telefonie), raport zmiany lidera i KPI z huba
     (ur/serwer/rozszerzenie.py) liczą je tą jedną funkcją. Bliźniak: kpi_awarii w hala.py; wspólne przypadki:
     testy/wektory-reduktora.json → kpi_awarii. Wcześniej każdy ekran liczył po swojemu i kierownik widział trzy
     różne przestoje tej samej zmiany. Reguły (KONTRAKT §6.1):
       * anulowana awaria (fałszywy alarm) nie liczy się NIGDZIE — ani do liczby, ani do przestoju, ani do reakcji;
       * liczba, MTTR, reakcja, MTBF, zatrzymania i typy — awarie ZGŁOSZONE w oknie [od, do);
       * przestój — przedział [zgłoszenie, potwierdzenie lidera) (trwająca: do „teraz”) PRZYCIĘTY do okna, także dla
         zamkniętej i dla zgłoszonej przed oknem (noc, która przeszła na ranną zmianę, liczy się rannej zmianie od 6:00);
       * dwie nakładające się awarie tej samej maszyny nie dublują przestoju — suma przedziałów bez nakładania, osobno
         na maszynę i na linię (linia stoi raz, nawet gdy stoją na niej dwie maszyny); przestój ogółem = suma po liniach;
       * MTBF (klasyczne, D44 — decyzja właściciela 2026-10-07) — średni czas PRACY maszyny między awariami
         ZATRZYMUJĄCYMI (priorytet z zatrzymuje: true): od potwierdzenia naprawy jednej do zgłoszenia następnej;
         zgłoszenie, które przyszło, gdy poprzednia awaria zatrzymująca tej maszyny jeszcze trwała, to ta sama przerwa;
         awarie bez zatrzymania nie przerywają czasu pracy;
       * czasy w ms, średnie z ułamkiem w dół; na minuty ekran zamienia RAZ, też w dół (formatCzasu, raport lidera).
     od / do / teraz: ISO albo ms; brak od/do = bez granicy. zatrzymujace: kody priorytetów z zatrzymuje: true.   */
  const msChwili = v => (v === null || v === undefined || v === '' ? null : typeof v === 'number' ? v : Date.parse(v));

  function przedzialPrzestoju(awaria, teraz) {
    if (!awaria || awaria.status === 'anulowana') return null;
    const d = awaria.dane || {};
    const start = msChwili(d.czas_zgloszenia);
    if (start === null || isNaN(start)) return null;
    const k = msChwili(d.czas_potwierdzenia);
    const koniec = k !== null && !isNaN(k) ? k : teraz;
    return [start, Math.max(start, koniec)];
  }

  /* Suma przedziałów przyciętych do [od, do) — nakładające się liczą się raz. */
  function sumaPrzedzialow(przedzialy, od, do_) {
    const lista = [];
    for (const [a, b] of przedzialy) {
      const s = od === null ? a : Math.max(a, od), k = do_ === null ? b : Math.min(b, do_);
      if (k > s) lista.push([s, k]);
    }
    lista.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let suma = 0, s = null, k = null;
    for (const [a, b] of lista) {
      if (s === null || a > k) { if (s !== null) suma += k - s; s = a; k = b; } else if (b > k) k = b;
    }
    return s === null ? suma : suma + k - s;
  }

  /* Przestój jednej awarii w oknie (raport zmiany: noc przechodząca na rano liczy się każdej zmianie po kawałku). */
  function przestojWOknieMs(awaria, od, do_, teraz) {
    const p = przedzialPrzestoju(awaria, msChwili(teraz) === null ? Date.now() : msChwili(teraz));
    return p ? sumaPrzedzialow([p], msChwili(od), msChwili(do_)) : 0;
  }

  /* Jeden podpis MTBF na każdym ekranie (Panel → Wskaźniki, UR → KPI) — D44. */
  const OPIS_MTBF = 'MTBF — średni czas pracy między awariami zatrzymującymi';

  function kpiAwarii(awarie, opcje) {
    const o = opcje || {};
    const od = msChwili(o.od), do_ = msChwili(o.do);
    const teraz = msChwili(o.teraz) === null ? Date.now() : msChwili(o.teraz);
    const zatrzymuje = new Set(o.zatrzymujace || []);
    const srednia = l => (l.length ? Math.floor(l.reduce((s, x) => s + x, 0) / l.length) : null);
    const wOknie = t => (od === null || t >= od) && (do_ === null || t < do_);
    const liniaAw = a => a.linia || (a.dane || {}).linia || '—';
    const maszynaAw = a => (a.dane || {}).maszyna || '—';
    const wszystkie = [];
    for (const a of awarie || []) {
      if (!a || (o.maszyna && maszynaAw(a) !== o.maszyna) || (o.linia && liniaAw(a) !== o.linia)) continue;
      const p = przedzialPrzestoju(a, teraz);
      if (p) wszystkie.push({ a, d: a.dane || {}, p, zgloszona: wOknie(p[0]) });
    }
    const naprawa = x => (x.d.czas_zakonczenia_ur ? msChwili(x.d.czas_zakonczenia_ur) - x.p[0] : null);
    const reakcja = x => (x.d.czas_przyjecia ? msChwili(x.d.czas_przyjecia) - x.p[0] : null);
    const liczby = (lista, f) => lista.map(f).filter(v => v !== null && !isNaN(v));
    // Czas pracy między przerwami jednej maszyny (D44): tylko awarie zatrzymujące; od potwierdzenia naprawy do
    // następnego zgłoszenia; zgłoszenie w trakcie trwającej przerwy = ta sama przerwa.
    const czasyPracy = lista => {
      const p = lista.filter(x => zatrzymuje.has(x.d.priorytet)).map(x => x.p).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      const przerwy = [];
      for (const [s, k] of p) {
        const ost = przerwy[przerwy.length - 1];
        if (ost && s < ost[1]) ost[1] = Math.max(ost[1], k); else przerwy.push([s, k]);
      }
      return przerwy.slice(1).map((b, i) => b[0] - przerwy[i][1]);
    };
    const grupy = klucz => {
      const g = new Map();
      for (const x of wszystkie) { const k = klucz(x.a); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
      return g;
    };
    const kolejnosc = (a, b) => (b.przestojMs - a.przestojMs) || (b.liczba - a.liczba) || (a.kod < b.kod ? -1 : a.kod > b.kod ? 1 : 0);
    const zatrzymania = l => l.filter(x => zatrzymuje.has(x.d.priorytet)).length;

    const maszyny = [], wszystkieOdstepy = [];
    for (const [kod, lista] of grupy(maszynaAw)) {
      const zgl = lista.filter(x => x.zgloszona), o2 = czasyPracy(zgl);
      const przestojMs = sumaPrzedzialow(lista.map(x => x.p), od, do_);
      wszystkieOdstepy.push(...o2);
      if (!zgl.length && !przestojMs) continue;
      maszyny.push({ kod, linia: liniaAw(lista[0].a), liczba: zgl.length, zatrzymania: zatrzymania(zgl), przestojMs,
                     mttrMs: srednia(liczby(zgl, naprawa)), mtbfMs: srednia(o2), reakcjaMs: srednia(liczby(zgl, reakcja)) });
    }
    maszyny.sort(kolejnosc);
    const linie = [];
    for (const [kod, lista] of grupy(liniaAw)) {
      const zgl = lista.filter(x => x.zgloszona);
      const przestojMs = sumaPrzedzialow(lista.map(x => x.p), od, do_);
      if (!zgl.length && !przestojMs) continue;
      linie.push({ kod, liczba: zgl.length, zatrzymania: zatrzymania(zgl), przestojMs, mttrMs: srednia(liczby(zgl, naprawa)) });
    }
    linie.sort(kolejnosc);
    const zgl = wszystkie.filter(x => x.zgloszona);
    const typy = new Map();
    for (const x of zgl) { const k = x.d.typ_usterki || 'brak'; typy.set(k, (typy.get(k) || 0) + 1); }
    const naprawy = liczby(zgl, naprawa);
    return {
      liczba: zgl.length, zakonczone: naprawy.length, zatrzymania: zatrzymania(zgl),
      mttrMs: srednia(naprawy), reakcjaMs: srednia(liczby(zgl, reakcja)), mtbfMs: srednia(wszystkieOdstepy),
      przestojMs: linie.reduce((s, l) => s + l.przestojMs, 0),
      maszyny, linie,
      typy: Array.from(typy, ([kod, liczba]) => ({ kod, liczba }))
        .sort((a, b) => (b.liczba - a.liczba) || (a.kod < b.kod ? -1 : a.kod > b.kod ? 1 : 0)),
    };
  }

  /* Wskaźniki za okres — Panel → Wskaźniki (D37, D47): awarie (kpiAwarii), próby i zlecenia JEDNĄ funkcją. Krótkie okresy
     (zmiana, dziś, wczoraj) liczy Panel z pamięci, „Zakres” (do 366 dni) — hub tą samą regułą (bliźniak wskazniki_okresu,
     wektory wektory-reduktora.json → wskazniki_okresu), więc liczby są te same, skąd by nie przyszły. Okno [od, do):
       * próby — rozpoczęte w oknie (`czas_rozpoczecia`, bez niego `utworzono`): liczba, sprawdzone, braki, wady {kod, ile}
         (ilość 0 albo brak = 1 sztuka, jak dotąd na Panelu);
       * zlecenia — zlecone w oknie (`czas_zlecenia`; zaplanowane, jeszcze nie zlecone — D47 — go nie mają): liczba,
         wykonane (wykonane + zamknięte), terminowość z tych, które mają termin: w terminie = wykonane do terminu; po terminie
         = wykonane później, otwarte po minionym terminie albo przepadłe (D35); otwarte przed terminem, anulowane i „nie może”
         się nie liczą. Ogółem, na dział i na osobę (1.51.0: ktoPracowal — kto zrobił, potem przydzielona, potem przyjęła), listy po kodzie. D76 (właściciel 2026-10-19:
         „licz tylko całość”): części rozdzielonego zlecenia (`nadrzedne`) nie liczą się nigdzie — liczy się całość, a całość
         „rozdzielona” po terminie jest po terminie jak otwarta.
     Nazwy (linie, działy, osoby) i procenty dokłada ekran.                                                              */
  const liczbaPola = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const poKodzie = (a, b) => (a.kod < b.kod ? -1 : a.kod > b.kod ? 1 : 0);
  /* Terminowość jednego zlecenia (reguła z komentarza wyżej; bliźniak: pętla w wskazniki_okresu): true — w terminie, false — po
     terminie, null — nie liczy się (bez terminu, otwarte przed terminem, „nie może”, przepadłe z braku łączności). Używa jej
     też HalaWyniki (Panel → Wyniki, „Moje wyniki”), żeby jedna reguła liczyła wszędzie. */
  function terminowoscZlecenia(z, teraz) {
    const d = (z && z.dane) || {}, t = msChwili(d.termin || null), wyk = msChwili(d.czas_wykonania || null);
    if (t === null || isNaN(t)) return null;
    if ((z.status === 'wykonane' || z.status === 'zamkniete') && wyk !== null && !isNaN(wyk)) return wyk <= t && !(Array.isArray(d.niewykonane) && d.niewykonane.length);   // 1.33.0: zamknięte z niewykonanymi nie jest „w terminie”
    const dzis = msChwili(teraz) === null ? Date.now() : msChwili(teraz);
    if ((z.status === 'nowe' || z.status === 'przyjete' || z.status === 'rozdzielone') && t < dzis) return false;
    // D78: przepadłe „z braku łączności” (hub albo tunel nie działał w czasie zadania) nie obniża terminowości.
    if (z.status === 'przepadlo' && d.bez_lacznosci !== true) return false;
    return null;
  }

  /* Kto faktycznie pracował nad zleceniem (właściciel 2026-11-20): przy checkliście to osoba, która odhaczyła NAJWIĘCEJ pozycji
     (wykonane + pominięte, pole `autor` wpisu) — nie ten, kto kliknął na końcu („Nie mogę”, „Zrobione” po zmianie, auto-zatwierdzenie).
     Bez odhaczonych pozycji: wykonał → wykonawca → przyjął → odrzucił (1.51.0, właściciel 17.12: zwykłe zadania nie mają już „Przyjmuję” —
     zadanie działu liczy się temu, kto je zrobił, potem osobie przydzielonej; `przyjal` zostaje dla starych zadań). Remis rozstrzyga pierwsza osoba w kolejności zapisu.
     Bliźniak: kto_pracowal w hala.py. Panel → „Zlecenia na osobę” i „Wyniki” liczą po tej samej osobie. */
  function ktoPracowal(d) {
    d = d || {};
    const licz = new Map();
    for (const mapa of [d.wykonane, d.pominiete]) {
      if (!mapa || typeof mapa !== 'object') continue;
      for (const w of Object.values(mapa)) if (w && w.autor) licz.set(w.autor, (licz.get(w.autor) || 0) + 1);
    }
    let kto = null, ile = 0;
    for (const [id, n] of licz) if (n > ile) { kto = id; ile = n; }
    return kto || d.wykonal || d.wykonawca || d.przyjal || d.odrzucil || null;
  }

  function wskaznikiOkresu(dane, opcje) {
    const o = opcje || {}, d0 = dane || {};
    const od = msChwili(o.od), do_ = msChwili(o.do);
    const teraz = msChwili(o.teraz) === null ? Date.now() : msChwili(o.teraz);
    const wOknie = v => { const t = msChwili(v || null); return t !== null && !isNaN(t) && (od === null || t >= od) && (do_ === null || t < do_); };
    const awarie = kpiAwarii(d0.awarie, { od, do: do_, teraz, zatrzymujace: o.zatrzymujace });
    let proby = 0, sprawdzone = 0, braki = 0;
    const wady = new Map();
    for (const p of d0.proby || []) {
      if (!p) continue;
      const d = p.dane || {};
      if (!wOknie(d.czas_rozpoczecia || p.utworzono)) continue;
      proby++; sprawdzone += liczbaPola(d.sprawdzone); braki += liczbaPola(d.braki);
      for (const x of d.wady || []) if (x && x.kod) wady.set(x.kod, (wady.get(x.kod) || 0) + (liczbaPola(x.ilosc) || 1));
    }
    const zl = (d0.zlecenia || []).filter(z => z && !(z.dane || {}).nadrzedne && wOknie((z.dane || {}).czas_zlecenia));
    const ogolem = { wTerminie: 0, poTerminie: 0 }, dzialy = new Map(), osoby = new Map();
    const dolicz = (mapa, kod, wynik) => {
      if (kod === null || kod === undefined || kod === '') return;
      const g = mapa.get(kod) || mapa.set(kod, { kod, wTerminie: 0, poTerminie: 0 }).get(kod);
      if (wynik) g.wTerminie++; else g.poTerminie++;
    };
    for (const z of zl) {
      const d = z.dane || {}, wynik = terminowoscZlecenia(z, teraz);
      if (wynik === null) continue;
      if (wynik) ogolem.wTerminie++; else ogolem.poTerminie++;
      dolicz(dzialy, d.dzial, wynik);
      dolicz(osoby, ktoPracowal(d), wynik);     // 1.51.0: osoba jak w Wynikach (zrobił → przydzielona → przyjęła), bliźniak hala_kpi
    }
    return {
      awarie,
      proby: { liczba: proby, sprawdzone, braki,
               wady: Array.from(wady, ([kod, ile]) => ({ kod, ile })).sort((a, b) => (b.ile - a.ile) || poKodzie(a, b)) },
      zlecenia: { liczba: zl.length, wykonane: zl.filter(z => z.status === 'wykonane' || z.status === 'zamkniete').length,
                  terminowosc: { wTerminie: ogolem.wTerminie, poTerminie: ogolem.poTerminie,
                                 dzialy: Array.from(dzialy.values()).sort(poKodzie), osoby: Array.from(osoby.values()).sort(poKodzie) } },
    };
  }

  /* Quality Alert po dacie „ważny do” jest jak wycofany (etap 3): lider go nie potwierdza, Panel go nie świeci.
     Status w kontrakcie dalej „aktywny” (nikt nie wysłał alert.wycofany) — o ważności decyduje czas. */
  function alertAktywny(alert, teraz) {
    if (!alert || alert.status !== 'aktywny') return false;
    const wd = msChwili(((alert.dane || {}).wazny_do) || null);
    return wd === null || isNaN(wd) || wd > (msChwili(teraz) === null ? Date.now() : msChwili(teraz));
  }

  /* D45 (O9, decyzja właściciela 2026-10-07): zlecenie wydane przez kierownika zakładu (rola `kierownik`) albo admina
     anuluje tylko kierownik albo admin — lider UR i kierownik KJ nie (hub i tak odrzuci: ODMOWA_ANULOWANIA). Role tego, kto zlecił,
     z hala.pracownicy (także osoba usunięta). Tylko reguła „kto” — status (nowe/przyjęte) sprawdza ekran. Bliźniak:
     blad_anulowania_zlecenia w hala.py. */
  const ROLE_ZAKLADU = ['kierownik', 'admin'];
  function moznaAnulowacZlecenie(zlecenie, pracownik, pracownicy) {
    const zlecil = ((zlecenie && zlecenie.dane) || {}).zlecil;
    // 1.44.0: Prezes odwołuje tylko swoje zlecenia, a zlecenia Prezesa — on albo Menedżer (admin; hub: Hub._blad_prezesa).
    if (jestPrezesem(pracownik && pracownik.role)) return !!pracownik.id && zlecil === pracownik.id;
    if (zlecilPrezes(zlecenie, pracownicy) && !(pracownik && (pracownik.id === zlecil || (pracownik.role || []).includes('admin')))) return false;
    const osoba = (pracownicy || []).find(p => p && p.id === zlecil);
    const zZakladu = role => (role || []).some(r => ROLE_ZAKLADU.includes(r));
    return !zZakladu(osoba && osoba.role) || zZakladu(pracownik && pracownik.role);
  }

  /* 1.44.0 (właściciel 2026-11-26): rola „Prezes” — tylko Panel Zarządczy GK, wgląd jak Kierownik zakładu, zleca tylko Kierownikowi
     zakładu i Menedżerowi. jestPrezesem — rola Prezesa bez roli zakładu (wtedy obowiązują zawężenia; bliźniak: tylko_prezes w hala.py).
     zlecilPrezes — zlecenie wydał Prezes bez roli zakładu (role zlecającego z hala.pracownicy; Prezes i kierownik w jednej osobie zleca jak
     kierownik — właściciel 2026-11-30): odbiera, zwraca, zmienia i odwołuje je on albo Menedżer. */
  function jestPrezesem(role) {
    const r = [].concat(role || []);
    return r.includes('prezes') && !r.some(x => ROLE_ZAKLADU.includes(x));
  }
  function zlecilPrezes(zlecenie, pracownicy) {
    const zlecil = ((zlecenie && zlecenie.dane) || {}).zlecil;
    const osoba = zlecil ? (pracownicy || []).find(p => p && p.id === zlecil) : null;
    return !!osoba && jestPrezesem(osoba.role);
  }

  /* D76 (właściciel 2026-10-19): „Kierownik zakładu wyznacza zadania (…) kierownikom innych działów. Kierownicy innych
     działów rozdzielają je między siebie i swoich podwładnych.” Kierownik działu = stale.dzialy[].rola_kierownika.
     dzialyKierownika — działy, którym osoba zleca i w których przekazuje / rozdziela: null = wszystkie (kierownik zakładu,
     admin), lider UR → ['ur']… Bliźniak: dzialy_kierownika w hala.py (hub odrzuca resztę, 403). */
  function dzialyKierownika(role, dzialyKontraktu) {
    const r = [].concat(role || []);
    if (r.some(x => ROLE_ZAKLADU.includes(x))) return null;
    return (dzialyKontraktu || []).filter(d => d && d.rola_kierownika && r.includes(d.rola_kierownika)).map(d => d.kod);
  }

  /* Id części rozdzielonego zlecenia (lista `rozdzial` — każde „Rozdziel” dopisuje osoby), bez powtórzeń. */
  function czesciRozdzialu(d) {
    const ids = [];
    for (const w of ((d && d.rozdzial) || [])) for (const x of ((w && w.podrzedne) || [])) if (typeof x === 'string' && !ids.includes(x)) ids.push(x);
    return ids;
  }

  /* Postęp rozdzielonego zlecenia: { wszystkie, zrobione, gotowe, czesci: [{id, wykonawca, status}] } albo null (nie było
     rozdzielone). zlecenia — lista obiektów (albo mapa id → obiekt). Anulowana część się nie liczy, brakująca — jako
     niezrobiona. Bliźniak: postep_rozdzialu w hala.py (wektory „rozdzial”); gotowe → hub sam zgłasza wykonanie. */
  const ZROBIONE_CZESCI = ['wykonane', 'zamkniete'];
  function postepRozdzialu(rodzic, zlecenia) {
    const ids = czesciRozdzialu((rodzic && rodzic.dane) || {});
    if (!ids.length) return null;
    const mapa = Array.isArray(zlecenia) ? new Map(zlecenia.filter(Boolean).map(z => [z.id, z])) : new Map(Object.entries(zlecenia || {}));
    const czesci = [];
    for (const id of ids) {
      const z = mapa.get(id) || {};
      if (z.status === 'anulowane') continue;
      const w = (z.dane || {}).wykonawca;
      czesci.push({ id, wykonawca: w === undefined ? null : w, status: z.status === undefined ? null : z.status });
    }
    const zrobione = czesci.filter(c => ZROBIONE_CZESCI.includes(c.status)).length;
    return { wszystkie: czesci.length, zrobione, gotowe: czesci.length > 0 && zrobione === czesci.length, czesci };
  }

  /* D76 (właściciel 2026-10-19: „pokazuj wszystkim upoważnionym wgląd do postępów (np. kier. zakł. to widzi)”): kto widzi
     szczegóły części rozdzielonego zlecenia (kto, ✓/○, kiedy zrobione, notatki i zdjęcia): kierownik zakładu i admin, ten,
     kto zlecił całość, ten, kto rozdzielił, i kierownik działu zlecenia (stale.dzialy[].rola_kierownika). Wykonawca części
     widzi swoją kartę — cudzych notatek i zdjęć nie. Konto ekranu — nie (to monitor, nie osoba). */
  function widziRozdzial(zlecenie, pracownik, dzialyKontraktu) {
    if (!pracownik) return false;
    const d = (zlecenie && zlecenie.dane) || {}, role = [].concat(pracownik.role || []);
    if (role.some(r => ROLE_ZAKLADU.includes(r))) return true;
    if (pracownik.id && (d.zlecil === pracownik.id || d.rozdzielil === pracownik.id)) return true;
    const dz = (dzialyKontraktu || []).find(x => x && x.kod === d.dzial);
    return !!(dz && dz.rola_kierownika && role.includes(dz.rola_kierownika));
  }

  /* Szczegóły części rozdzielonego zlecenia (do wglądu — widziRozdzial): [{id, wykonawca, status, czasWykonania,
     notatki: [tekst], zdjecia: [id], powod}] w kolejności rozdziału, bez anulowanych (jak postepRozdzialu). Notatki
     i zdjęcia z kroków (zlecenie.postep) i z „Zrobione”; powod — „Nie mogę”. */
  function szczegolyRozdzialu(rodzic, zlecenia) {
    const p = postepRozdzialu(rodzic, zlecenia);
    if (!p) return null;
    const mapa = Array.isArray(zlecenia) ? new Map(zlecenia.filter(Boolean).map(z => [z.id, z])) : new Map(Object.entries(zlecenia || {}));
    return p.czesci.map(c => {
      const d = (mapa.get(c.id) || {}).dane || {};
      const kroki = [].concat(d.postep || []).filter(e => e && typeof e === 'object');
      const tekst = v => String(v === null || v === undefined ? '' : v).trim();
      return { id: c.id, wykonawca: c.wykonawca, status: c.status, czasWykonania: d.czas_wykonania || null,
               notatki: kroki.map(e => tekst(e.uwagi)).concat(tekst(d.uwagi_wykonania)).filter(Boolean),
               zdjecia: [...new Set(kroki.reduce((l, e) => l.concat(e.zdjecia || []), []).concat(d.zdjecia_wykonania || []).filter(x => typeof x === 'string'))],
               powod: tekst(d.powod_odrzucenia) || null };
    });
  }

  /* Czy ta osoba może przy tym zleceniu dać „Przekaż” / „Rozdziel” (ekran — hub i tak sprawdza): kierownik działu
     zlecenia (albo kierownik zakładu, admin), zlecenie do zrobienia albo już rozdzielone; części zlecenia i checklisty
     nie rozdziela się dalej (przekazać — można). { przekaz, rozdziel } */
  function mozeRozdzielic(zlecenie, pracownik, dzialyKontraktu) {
    const z = zlecenie || {}, d = z.dane || {};
    const zakres = dzialyKierownika(pracownik && pracownik.role, dzialyKontraktu);
    const moj = !!pracownik && (zakres === null ? (dzialyKontraktu || []).some(x => x && x.kod === d.dzial && x.rola_kierownika) : zakres.includes(d.dzial));
    const otwarte = ['nowe', 'przyjete'].includes(z.status);
    const dzieli = !d.nadrzedne && !(Array.isArray(d.pozycje) && d.pozycje.length);
    return { przekaz: moj && otwarte, rozdziel: moj && dzieli && (otwarte || z.status === 'rozdzielone') };
  }

  /* Nowe zlecenie: czy idzie „do kierownika działu” (pole do_kierownika). Tylko kierownik zakładu (i admin), dział
     z kierownikiem (UR, KJ), bez wybranej osoby. Lider Utrzymania Ruchu dla swojego działu zleca wprost — jest tym kierownikiem.
     Bliźniak: do_kierownika w hala.py — ta sama reguła dla wystąpień zapisanych z harmonogramu (P18, 2026-10-19). */
  // D102 (właściciel 2026-11-24): Magazyn nie idzie „do kierownika działu” — widzą go i biorą wszyscy z magazynu. Bliźniak: hala.py → DZIALY_BEZ_DO_KIEROWNIKA.
  const DZIALY_BEZ_DO_KIEROWNIKA = ['magazyn'];
  function doKierownika(dane, rolaAutora, dzialyKontraktu) {
    const d = dane || {};
    if (d.wykonawca || DZIALY_BEZ_DO_KIEROWNIKA.includes(d.dzial) || dzialyKierownika(rolaAutora, dzialyKontraktu) !== null) return false;
    return (dzialyKontraktu || []).some(x => x && x.kod === d.dzial && x.rola_kierownika);
  }

  /* D55: awarię anuluje tylko UR (mechanik, lider UR), administrator albo osoba, która ją zgłosiła (pomyłka);
     R7 (2026-11-09, D80): także kierownik zakładu (fałszywy alarm widoczny w Panelu).
     Status (zgłoszona/przyjęta) sprawdza ekran. Bliźniak: blad_anulowania_awarii w hala.py. */
  const ROLE_ANULUJACE_AWARIE = ['mechanik', 'kierownik_ur', 'kierownik', 'admin'];
  function moznaAnulowacAwarie(awaria, pracownik) {
    if (!pracownik) return false;
    if ((pracownik.role || []).some(r => ROLE_ANULUJACE_AWARIE.includes(r))) return true;
    return ((awaria && awaria.dane) || {}).zglosil === pracownik.id;
  }

  /* D3 (2026-11-25): „Urlopy” (lider UR, kierownik KJ — urlopy swojego działu) i „Administracja” (Menedżer) w „Więcej” aplikacji UR i KJ.
     Ekrany już są w Panelu Zarządczym GK i dzielą z nim konto — UR i KJ dają tylko przejście (adres względny ../panel/, jak w STYL-GK §8),
     bez powielania ekranu i bez nowych endpointów. Czysta funkcja: [{ tekst, adres }] zależnie od roli (Menedżer ma Urlopy w Administracji). */
  /* Właściciel 2026-11-26: Menedżer (admin) ma pełne uprawnienia w każdej aplikacji — w GK Produkcja, UR i KJ ma skrót do Panelu
     Zarządczego GK (do 10.12 pozycja „Administracja” w „Więcej”). Adres względny `../panel/`: na Pages i na hubie aplikacje leżą obok siebie
     (/<repo>/ur/ → /<repo>/panel/, /ur/ → /panel/). Urlopy zespołu (lider UR, kierownik KJ) są od 26.11 ekranem w samej aplikacji
     (wspolne/klient/urlopy.js, Hala.mozeUrlopyZespolu), więc nie prowadzą już do Panelu.
     Od 2026-12-11 (Administracja → Ustawienia, decyzja właściciela 10.12): pozycja stoi w Ustawienia → Zakład i nazywa się „Ustawienia
     w Panelu Zarządczym GK”; adres #administracja zostaje (Panel przekierowuje go do Ustawień).
     W5 (właściciel 17.12, jedna aplikacja „GK Produkcja”): napis „Ustawienia zakładu”; pola modul/kotwica (dodane, adres bez zmian) —
     w powłoce link otwiera moduł panel w jej ramce (Hala.otworzModul; linki ../<moduł>/ przechwytuje też pilnujLinkowModulow). */
  function skrotyDoPanelu(pracownik) {
    const role = (pracownik && pracownik.role) || [];
    if (role.includes('admin')) return [{ tekst: 'Ustawienia zakładu', adres: '../panel/#administracja', modul: 'panel', kotwica: '#administracja' }];
    /* Audyt końcowy 18.12 (R7): Lider UR i Kierownik KJ mają tabelę ról swojego działu w Ustawieniach Zakładu, ale ich Ustawienia (UR, KJ)
       to tylko Moje konto, a powłoka nie powtarza Ustawień Zakładu w menu — stąd pozycja „Role i uprawnienia” (Zakład → część Role).
       Kierownik zakładu i Prezes mają moduł Zakład jako główny (Role są w jego Ustawieniach). */
    // Noc 19/20.12: Lider Magazynu tak samo (moduł Produkcja → Ustawienia → Zakład → „Role i uprawnienia”, tabela Magazynu).
    if (role.some(r => r === 'kierownik_ur' || r === 'kierownik_kj' || r === 'kierownik_mag') && !role.some(r => r === 'kierownik' || r === 'prezes')) {
      return [{ tekst: 'Role i uprawnienia', ikona: 'zamek', adres: '../panel/#role', modul: 'panel', kotwica: '#role' }];
    }
    return [];
  }

  /* W5 (właściciel 17.12): jedna aplikacja „GK Produkcja” = powłoka (powloka.html, wspolne/klient/powloka.js — window.GKPowloka) i cztery
     dotychczasowe aplikacje jako moduły w jej ramkach (to samo źródło). Moduł działa jak dziś (własny Hala.utworz, baza hala-<moduł>,
     worker, push); tu tylko umowa z powłoką:
     - Hala.wPowloce() — strona jest ramką powłoki (top !== self i rodzic ma GKPowloka);
     - Hala.trybBezposredni(aplikacja) — moduł otwarty sam na wierzchu (?sam=1 albo zapamiętane hala.<moduł>.powloka = {"sam":true});
     - Hala.ostatnia — ostatni obiekt z Hala.utworz; w ramce utworz woła parent.GKPowloka.zglosModul(aplikacja, hala, window);
     - haczyk sesji (haczykPowloki) — tylko strona wejścia na wierzchu, bez ?sam=1, gdy window.GK_POWLOKA_WLACZONA === true
       (strażnik powloka-wejscie.js ustawia ją zawsze: true albo false — wyłącznik, plan B): osoba z jednym modułem (tym) → {"sam":true} (tryb bezpośredni, dzisiejsza aplikacja);
       z kilkoma → klucz usunięty i powloka.html (logowanie, menu z grupami); wylogowanie → powloka.html (logowanie zawsze przez powłokę).
     Hasło nigdy nie trafia do pamięci przeglądarki — rozesłanie logowania to konto.js → GKPowloka.poZalogowaniu (tylko zmienna). */
  const MODULY_POWLOKI = ['panel', 'lider', 'ur', 'kj'];
  const SKOK_POWLOKI_MS = 3000;            // jak strażnik powloka-wejscie.js: drugi skok do powłoki w 3 s = brak pętli bez sieci
  function wPowloce() {
    try { return !!(global.top && global.top !== global.self && global.parent && global.parent.GKPowloka); } catch (e) { return false; }
  }
  // Moduł ze ścieżki strony: przedostatni człon ('/repo/lider/index.html' → 'lider', '/ur/' → 'ur'), tylko panel|lider|ur|kj.
  function modulZeSciezki(sciezka) {
    const c = String(sciezka || '').split('/');
    c.pop();
    const m = c.pop();
    return MODULY_POWLOKI.includes(m) ? m : null;
  }
  function parametrSam() {
    try { return new URLSearchParams(global.location.search || '').get('sam') === '1'; } catch (e) { return false; }
  }
  function trybBezposredni(aplikacja) {
    if (wPowloce()) return false;
    try {
      if (global.top !== global.self) return false;
      const app = aplikacja || modulZeSciezki(global.location.pathname);
      if (!MODULY_POWLOKI.includes(app)) return false;
      if (parametrSam()) return true;
      const w = JSON.parse(global.localStorage.getItem('hala.' + app + '.powloka') || 'null');
      return !!(w && w.sam === true);
    } catch (e) { return false; }
  }
  /* Czysta (testy: klient-testy.js): co zrobić po zdarzeniu 'start'/'sesja' modułu otwartego samodzielnie.
     → { klucz: '{"sam":true}' (zapisz) | null (usuń) | undefined (bez zmian), przejdz: adres powłoki | null }.
     Bez kontraktu w pamięci nie zgadujemy (zostaje jak jest). Wylogowanie z powodem D78 (polaczenie_wrocilo, koniec_zaufania —
     ekran logowania ma podpowiedź osoby z pamięci strony) i inne_konto (okno „Zaloguj się na swoje konto”) zostaje na miejscu. */
  const ZOSTAN_PRZY_WYLOGOWANIU = ['polaczenie_wrocilo', 'koniec_zaufania', 'inne_konto'];
  function decyzjaSesjiPowloki(s, pracownik, aplikacja, kontrakt, hash) {
    if (s && s.zalogowany) {
      if (!kontrakt || !kontrakt.aplikacje || !pracownik) return { klucz: undefined, przejdz: null };
      const m = modulyOsoby(pracownik, aplikacja, kontrakt);
      if (m.length === 1 && m[0] === aplikacja) return { klucz: JSON.stringify({ sam: true }), przejdz: null };
      return { klucz: null, przejdz: 'powloka.html' + (hash || '') };
    }
    if (s && ZOSTAN_PRZY_WYLOGOWANIU.includes(s.powod)) return { klucz: undefined, przejdz: null };
    /* D113, audyt po aktualizacji 2 (18.12): koniec zmiany Magazynu — konto magazynierów (tryb bezpośredni) zostaje na ekranie logowania
       z tekstem huba („Na I zmianie magazyn prowadzi Lider Magazynu…”); przejście do powłoki przeładowywało stronę i tekst znikał. */
    if (s && s.kod === KOD_POZA_ZMIANA_MAGAZYNU) return { klucz: undefined, przejdz: null };
    return { klucz: null, przejdz: 'powloka.html' };
  }
  // Otwiera ekran innego modułu: w powłoce jej ramka, poza nią zwykłe przejście (adres względny, jak skrotyDoPanelu).
  function otworzModul(modul, kotwica) {
    const k = kotwica ? (String(kotwica).startsWith('#') ? String(kotwica) : '#' + kotwica) : '';
    if (wPowloce()) { try { global.parent.GKPowloka.otworz(modul, k); return; } catch (e) { /* niżej: zwykłe przejście */ } }
    global.location.href = `../${modul}/${k}`;
  }
  /* W ramce powłoki link do innego modułu (../panel/#administracja z dowolnego ekranu) nie może przeładować ramki na cudzy moduł —
     otwiera go powłoka. Jeden nasłuch w fazie przechwytywania na dokument; tylko adresy katalogu modułu (…/<m>/ albo …/<m>/index.html). */
  function pilnujLinkowModulow(aplikacja) {
    if (typeof document === 'undefined' || !document.addEventListener || global.__halaLinkiModulow) return;
    global.__halaLinkiModulow = true;
    document.addEventListener('click', ev => {
      const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a || ev.defaultPrevented || a.target === '_blank' || a.hasAttribute('download') || !wPowloce()) return;
      let u;
      try { u = new URL(a.getAttribute('href'), global.location.href); } catch (e) { return; }
      if (u.origin !== global.location.origin || !/\/(index\.html)?$/.test(u.pathname)) return;
      const m = modulZeSciezki(u.pathname);
      if (!m || m === aplikacja) return;
      ev.preventDefault();
      otworzModul(m, u.hash);
    }, true);
  }

  /* 1.54.0 (właściciel 2026-12-18): Prezes ma w GK Produkcja wszystkie moduły jak Menedżer, ale w Produkcji (lider), Utrzymaniu Ruchu
     (ur) i Kontroli Jakości (kj) TYLKO OGLĄDA — gdy nie ma innej roli, którą to wejście wpuszcza (role_wejscia huba bez `prezes`).
     Bliźniak: hala.py → podglad_prezesa (hub odrzuca zdarzenia, pliki i zapisy tras rozszerzeń z kodem `podglad_prezesa`).
     Klient: h.zapisz / h.dodajPlik odmawiają od razu (nic nie trafia do kolejki), a <body> dostaje klasę `gk-tylko-podglad`
     (hala.css i arkusze modułów chowają przyciski zmian). Zakład (panel) — bez zmian (1.44.0). */
  const WEJSCIA_PODGLADU_PREZESA = ['lider', 'ur', 'kj'];
  const KOD_PODGLADU_PREZESA = 'podglad_prezesa';
  const TEKST_PODGLADU_PREZESA = 'Prezes w modułach Produkcja, Utrzymanie Ruchu i Kontrola Jakości tylko ogląda — zmiany robią osoby z tych działów.';
  /* Bez kontraktu (pierwszy start bez sieci): role grupy GK Produkcja bez ekranu i Prezesa (jak role_wejscia w 1.54.0). */
  const ROLE_GRUPY_PRODUKCJA = ['lider', 'mistrz', 'brygadzista_sp', 'kierownik', 'admin', 'kierownik_mag', 'pracownik_mag', 'mechanik',
    'kierownik_ur', 'kontroler', 'kierownik_kj'];
  function roleWejscia(aplikacja, kontrakt) {
    const apl = (kontrakt && kontrakt.aplikacje) || {};
    const a = apl[aplikacja];
    if (!a) return ROLE_GRUPY_PRODUKCJA.slice();
    const wynik = new Set(a.role || []);
    if (!a.grupa) return [...wynik];
    const grupy = (kontrakt.stale && kontrakt.stale.grupy_aplikacji) || {};
    const tylkoWlasne = (grupy[a.grupa] || {}).role_tylko_wlasnej_aplikacji || [];
    for (const k of Object.keys(apl)) {
      if (apl[k] && apl[k].grupa === a.grupa) for (const r of apl[k].role || []) if (!tylkoWlasne.includes(r)) wynik.add(r);
    }
    return [...wynik];
  }
  function podgladPrezesa(role, aplikacja, kontrakt) {
    const r = [].concat(role || []);
    if (!r.includes('prezes') || !WEJSCIA_PODGLADU_PREZESA.includes(aplikacja)) return false;
    const wejscie = roleWejscia(aplikacja, kontrakt).filter(x => x !== 'prezes');
    return !r.some(x => wejscie.includes(x));
  }

  /* E2 (kontrakt 1.50.0, właściciel 2026-12-17): cztery ikony GK Produkcja (lider, ur, kj, panel) to wejścia jednej aplikacji —
     hub wpuszcza przez każde role całej grupy (`aplikacje.<app>.grupa`), a uprawnienia dalej liczy po rolach osoby.
     Czyste funkcje (testy: klient-testy.js):
     - modulyOsoby → wejścia grupy, w których osoba ma rolę (`aplikacje.<app>.role`), zawsze z bieżącym wejściem na początku —
       z tych przedrostków hala.zapytaj i hala.kamera przyjmują trasy (/api/v1/<moduł>/…); serwer i tak sprawdza role.
     - wejscieOsoby → { wlasne, cel }: czy bieżące wejście pokazuje ekrany osoby (ma rolę tej aplikacji), a gdy nie — które
       wejście jej podpowiedzieć ({ kod, nazwa }, pierwsze z `stale.grupy_aplikacji.<grupa>.kolejnosc`). Bez kontraktu: wlasne. */
  function modulyOsoby(pracownik, aplikacja, kontrakt) {
    const apl = (kontrakt && kontrakt.aplikacje) || {};
    const grupa = (apl[aplikacja] || {}).grupa;
    const role = (pracownik && pracownik.role) || [];
    const wynik = [aplikacja];
    if (!grupa) return wynik;
    for (const [kod, a] of Object.entries(apl)) {
      if (kod !== aplikacja && a && a.grupa === grupa && (a.role || []).some(r => role.includes(r))) wynik.push(kod);
    }
    return wynik;
  }
  function wejscieOsoby(pracownik, aplikacja, kontrakt) {
    const apl = (kontrakt && kontrakt.aplikacje) || {};
    const a = apl[aplikacja];
    const role = (pracownik && pracownik.role) || [];
    if (!a || !pracownik || (a.role || []).some(r => role.includes(r))) return { wlasne: true, cel: null };
    const grupy = (kontrakt.stale && kontrakt.stale.grupy_aplikacji) || {};
    const kolejnosc = ((grupy[a.grupa] || {}).kolejnosc || []).concat(Object.keys(apl));
    const kod = kolejnosc.find(k => apl[k] && apl[k].grupa === a.grupa && (apl[k].role || []).some(r => role.includes(r)));
    return { wlasne: false, cel: kod ? { kod, nazwa: apl[kod].nazwa || kod } : null };
  }

  /* Etap 6a (2026-11-10): „Moje zgłoszenia” w Liderze, UR i KJ — awarie i zgłoszenia nieprawidłowości zgłoszone przez zalogowaną
     osobę. Zgłoszenie nieprawidłowości w słowach ze słownika GK (Zgłoszone / Przyjęte / Odrzucone); awaria od 2026-12-07 (K-H12, wybór
     właściciela) nazywa się tu tak samo jak na ekranie Awarie — etykietą statusu z kontraktu („Pracownik UR w drodze”, „Naprawa w toku”,
     „Wstrzymana”…), bo dwa różne słowa na ten sam stan („W naprawie” z dopiskiem „Wstrzymana”) myliły. Słowa awarii w STATUSY_ZGLOSZEN
     zostają tylko na wypadek obiektu bez etykiety (stary zapis w pamięci telefonu); kolor plakietki bierze się stąd zawsze. Czysta funkcja: dostaje obiekty
     (z widoku aplikacji i/lub z GET /api/v1/ja/zgloszenia — ten sam kształt) i zwraca wiersze, najnowsze zgłoszenie pierwsze.
     Obiekt innej osoby (dane.zglosil) odpada tu, a serwer i tak oddaje tylko własne. Zapis z kolejki telefonu (_oczekuje) ma
     oczekuje: true — człowiek widzi, że jeszcze nie dotarł. */
  const STATUSY_ZGLOSZEN = {
    // Słownik kolorów GK (właściciel 16.12): przyjęte = w toku (info), czeka na potwierdzenie = uwaga, zielony tylko na koniec pracy.
    awaria: { zgloszona: ['Zgłoszone', 'alarm'], przyjeta: ['Przyjęte', 'info'], w_trakcie: ['W naprawie', 'info'], wstrzymana: ['W naprawie', 'info'],
              oczekuje_potwierdzenia: ['Zrobione', 'uwaga'], zamknieta: ['Zrobione', 'ok'], anulowana: ['Odwołane', 'neutral'] },
    zgloszenie: { nowe: ['Zgłoszone', 'uwaga'], przyjete: ['Przyjęte', 'info'], odrzucone: ['Odrzucone', 'neutral'] },
  };
  /* „Jan Kowalski” → „Jan K.” (jak w pasku zespołu; na wąskim ekranie telefonu pełne nazwisko się nie mieści). */
  function skrotOsoby(nazwa) {
    const c = String(nazwa || '').trim().split(/\s+/).filter(Boolean);
    if (c.length < 2) return c[0] || '';
    return `${c[0]} ${c[c.length - 1].charAt(0).toUpperCase()}.`;
  }
  /* „HH:MM” czasu zakładu (jedna funkcja dla zgłoszeń i paska połączenia); zła chwila — pusty napis. */
  const godzinaZakladu = ms => { if (isNaN(ms)) return ''; const l = lokalny(ms); return `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`; };
  function wierszeMoichZgloszen(obiekty, o) {
    const op = o || {};
    const ludzie = op.pracownicy || [];
    const osoba = id => { const p = ludzie.find(x => x && x.id === id); return p ? p.nazwa : (id || ''); };
    const maszyny = (op.slowniki || {}).maszyny || {};
    const wyniki = new Map();
    for (const x of obiekty || []) {
      if (!x) continue;
      const rodzaj = x.rodzaj || x.typ;
      const mapa = STATUSY_ZGLOSZEN[rodzaj];
      const d = x.dane || {};
      if (!mapa || !op.ja || d.zglosil !== op.ja) continue;
      const [slowoGK, klasa] = mapa[x.status] || [x.etykieta || x.status, 'neutral'];
      const slowo = rodzaj === 'awaria' && x.etykieta ? x.etykieta : slowoGK;
      const m = d.maszyna ? ((maszyny[d.maszyna] || {}).nazwa || d.maszyna) : '';
      const czasMs = Date.parse(d.czas_zgloszenia || x.utworzono);
      const czesci = [];
      if (rodzaj === 'awaria') {
        // Nazwa stanu stoi już na plakietce (K-H12), więc tu zostaje sam człowiek: „Pracownik UR: Piotr Z.” (samo nazwisko nie mówi, kto to).
        if (['przyjeta', 'w_trakcie', 'wstrzymana'].includes(x.status) && d.mechanik) czesci.push('Pracownik UR: ' + skrotOsoby(osoba(d.mechanik)));
        if (x.status === 'anulowana' && d.powod_anulowania) czesci.push(d.powod_anulowania);
      } else {
        if (x.status === 'odrzucone' && d.powod_odrzucenia) czesci.push(d.powod_odrzucenia);
        if (x.status === 'przyjete') czesci.push(d.zlecenie ? 'zrobiono z tego zadanie' : (d.uwagi_przyjecia || ''));
      }
      const wiersz = { rodzaj, id: x.id, numer: x.numer || '', status: slowo, statusKod: x.status, klasa, aktywny: !!x.aktywny,
                       tytul: rodzaj === 'awaria' ? `Awaria${m ? ' — ' + m : ''}` : (d.tytul || 'Nieprawidłowość'), maszyna: d.maszyna || '',
                       opis: d.opis || '', czas: d.czas_zgloszenia || x.utworzono || '', czasMs: isNaN(czasMs) ? 0 : czasMs,
                       godzina: godzinaZakladu(czasMs), mozeAnulowac: rodzaj === 'awaria' && d.zglosil === op.ja && (x.status === 'zgloszona' || x.status === 'przyjeta'), szczegol: czesci.filter(Boolean).join(' · '), oczekuje: !!x._oczekuje, zmieniono: x.zmieniono || '' };
      const klucz = rodzaj + '|' + x.id;
      const byl = wyniki.get(klucz);
      // Ten sam obiekt z widoku telefonu i z serwera: bierzemy świeższy (zapis z kolejki jest zawsze świeższy).
      if (!byl || x._oczekuje || String(wiersz.zmieniono) >= String(byl.zmieniono)) wyniki.set(klucz, wiersz);
    }
    return Array.from(wyniki.values()).sort((a, b) => b.czasMs - a.czasMs);
  }

  /* Etap 6b (2026-11-10): zgłaszana maszyna ma już otwartą awarię → podpowiedź „Dodać do niej?”. To tylko podpowiedź —
     offline albo bez danych o awariach lista jest pusta i zgłoszenie idzie normalnie. Najstarsza otwarta (od niej liczy się przestój). */
  function otwartaAwariaMaszyny(lista, maszyna) {
    if (!maszyna) return null;
    return (lista || []).filter(a => a && a.aktywny && (a.dane || {}).maszyna === maszyna)
      .sort((a, b) => String((a.dane || {}).czas_zgloszenia).localeCompare(String((b.dane || {}).czas_zgloszenia)))[0] || null;
  }
  /* Tekst podpowiedzi; o.mozeDopisac: czy ta osoba może dopisać notatkę do awarii (awaria.komentarz) — kontroler i kierownik KJ nie. */
  function podpowiedzODuplikacie(a, o) {
    const op = o || {};
    const d = (a && a.dane) || {};
    const m = d.maszyna ? ((((op.slowniki || {}).maszyny || {})[d.maszyna] || {}).nazwa || d.maszyna) : '';
    const kto = d.zglosil ? skrotOsoby((((op.pracownicy || []).find(x => x && x.id === d.zglosil)) || {}).nazwa || '') : '';
    const od = godzinaZakladu(Date.parse(d.czas_zgloszenia));
    const poczatek = `Maszyna ${m} ma już otwartą awarię${od ? ' od ' + od : ''}${kto ? ` (${kto})` : ''}.`;
    return op.mozeDopisac === false ? poczatek : `${poczatek} Dodać do niej?`;
  }
  /* Czy rola może dopisać notatkę do awarii — z kontraktu (awaria.komentarz.role), administrator zawsze. */
  function mozeDopisacDoAwarii(pracownik, kontrakt) {
    const role = (pracownik && pracownik.role) || [];
    const spec = (kontrakt && kontrakt.zdarzenia && kontrakt.zdarzenia['awaria.komentarz']) || {};
    return role.includes('admin') || (spec.role || []).some(r => role.includes(r));
  }

  /* Nagłówek menu (właściciel 2026-11-23): pod imieniem osoby stoi NAZWA ROLI, a pod nią stała nazwa programu. Rola = etykieta z
     kontraktu (stale.role, bez nawiasu na końcu: „Ekran”, nie „Ekran (konto urządzenia…)”). Osoba z kilkoma rolami: najwyższa
     z kolejności NAJWYZSZA_ROLA, ale tylko spośród ról, które dana aplikacja przyjmuje (kontrakt.aplikacje.<kod>.role) — mechanik
     z dodatkową rolą lidera w GK Utrzymanie Ruchu pokazuje „Pracownik Utrzymania Ruchu”. Bez ról — pusty napis. Tylko napis, nic nie egzekwuje. */
  const NAJWYZSZA_ROLA = ['prezes', 'admin', 'kierownik', 'kierownik_ur', 'kierownik_kj', 'kierownik_mag', 'mistrz', 'lider', 'brygadzista_sp', 'mechanik', 'kontroler', 'pracownik_mag', 'ekran'];
  /* Gdy kontraktu jeszcze nie ma (pierwszy start bez sieci i bez kopii) — te same nazwy co stale.role w zdarzenia.json. */
  const NAZWY_ROL_AWARYJNE = { prezes: 'Prezes', admin: 'Menedżer', kierownik: 'Kierownik zakładu', kierownik_ur: 'Lider Utrzymania Ruchu', kierownik_kj: 'Kierownik Kontroli Jakości', kierownik_mag: 'Lider Magazynu',
    mistrz: 'Mistrz Produkcji GK', lider: 'Lider Produkcji GK', brygadzista_sp: 'Lider Produkcji SP', mechanik: 'Pracownik Utrzymania Ruchu', kontroler: 'Pracownik Kontroli Jakości', pracownik_mag: 'Pracownik Magazynu', ekran: 'Ekran' };
  /* Od 2026-11-25 pełne nazwy ról są w kontrakcie (stale.role: „Lider Utrzymania Ruchu” itd.), więc menu nie ma osobnych nazw. */
  function nazwaRoliMenu(pracownik, kontrakt, aplikacja) {
    const role = [].concat((pracownik && pracownik.role) || []);
    if (!role.length) return '';
    const wApce = ((((kontrakt || {}).aplikacje || {})[aplikacja] || {}).role) || null;
    const kandydaci = wApce ? role.filter(r => wApce.includes(r)) : [];
    const lista = kandydaci.length ? kandydaci : role;
    const rangi = r => { const i = NAJWYZSZA_ROLA.indexOf(r); return i < 0 ? 99 : i; };
    const kod = lista.slice().sort((a, b) => rangi(a) - rangi(b))[0];
    const nazwy = (((kontrakt || {}).stale || {}).role) || {};
    return String(nazwy[kod] || NAZWY_ROL_AWARYJNE[kod] || kod).split(' (')[0];
  }

  /* Etap 6c: czy po tej czynności na zleceniu pokazać „Cofnij”. `przed` = zlecenie PRZED czynnością (jego status wraca). Zgodnie z kontraktem
     1.25.0: czynność jest na liście stale.cofniecia, status sprzed niej jest dozwolony, zlecenie nie jest częścią rozdzielonego, hub zna
     zlecenie.cofniete (nowy klient przy starym hubie nie obiecuje nic, czego serwer nie zrobi), a rola ma prawo do cofanej czynności
     (hub sprawdza to samo). Bliźniak: _blad_cofniecia w hala.py. */
  function mozeCofnac(kontrakt, pracownik, typ, przed) {
    const k = kontrakt || {};
    const cfg = ((k.stale || {}).cofniecia || {})[typ];
    const spec = (k.zdarzenia || {})[typ], cof = (k.zdarzenia || {})['zlecenie.cofniete'];
    if (!cfg || !spec || !cof || !przed || !(cfg.do || []).includes(przed.status) || (przed.dane || {}).nadrzedne) return false;
    const role = (pracownik && pracownik.role) || [];
    if (!pracownik || !role.length) return false;
    return role.includes('admin') || ((spec.role || []).some(r => role.includes(r)) && (cof.role || []).some(r => role.includes(r)));
  }

  /* Etap 2b (D82, 2026-11-09). Działy, w których pracuje osoba (ma rolę z listy `role` działu). Bliźniak: dzialy_osoby w hala.py. */
  function dzialyOsoby(role, dzialyKontraktu) {
    const r = [].concat(role || []);
    return (dzialyKontraktu || []).filter(d => d && ((d.role || []).some(x => r.includes(x)))).map(d => d.kod);
  }

  /* R2: lider UR i kierownik KJ zamykają i zwracają (Odbierz / Zamknij / Zwróć) tylko zlecenia swojego działu; kierownik zakładu i admin —
     wszystkie. Ekran pokazuje przyciski tylko wtedy; hub: blad_odbioru_zlecenia (najpierw „tylko loguj”, potem 403). */
  function mozeOdebracZlecenie(zlecenie, pracownik, dzialyKontraktu, pracownicy) {
    // 1.44.0: Prezes odbiera i zwraca tylko swoje zlecenia; zlecenie Prezesa odbiera on albo Menedżer (`pracownicy` — role zlecającego;
    // bez listy reguła „zlecenie Prezesa” nie jest liczona — tak liczy się sam wgląd w dowody).
    const zlecil = ((zlecenie && zlecenie.dane) || {}).zlecil;
    if (jestPrezesem(pracownik && pracownik.role)) return !!pracownik.id && zlecil === pracownik.id;
    if (pracownicy && zlecilPrezes(zlecenie, pracownicy) && !(pracownik && (pracownik.id === zlecil || (pracownik.role || []).includes('admin')))) return false;
    const zakres = dzialyKierownika(pracownik && pracownik.role, dzialyKontraktu);
    return zakres === null || zakres.includes(((zlecenie && zlecenie.dane) || {}).dzial);
  }

  /* R5: urlop osobie wpisuje lider UR i kierownik KJ tylko z działu, którym kieruje; kierownik zakładu i admin — każdej.
     Bliźniak: blad_urlopu_osoby w hala.py. */
  function mozeUrlopOsoby(osoba, pracownik, dzialyKontraktu) {
    const zakres = dzialyKierownika(pracownik && pracownik.role, dzialyKontraktu);
    if (zakres === null) return true;
    return dzialyOsoby(osoba && osoba.role, dzialyKontraktu).some(k => zakres.includes(k));
  }

  /* D71: niedziela Wielkanocna (Meeus/Jones/Butcher) i dni ustawowo wolne w Polsce {'RRRR-MM-DD': nazwa} — Wigilia od 2025.
     Bliźniak: swieta_pl w hala.py. */
  function wielkanoc(rok) {
    const a = rok % 19, b = Math.floor(rok / 100), c = rok % 100, d = Math.floor(b / 4), e = b % 4;
    const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
    const mies = Math.floor((h + l - 7 * m + 90) / 25);
    return Date.UTC(rok, mies - 1, (h + l - 7 * m + 33 * mies + 19) % 32);
  }
  const _swieta = new Map();
  function swietaPL(rok) {
    if (_swieta.has(rok)) return _swieta.get(rok);
    const w = {}, dzien = ms => new Date(ms).toISOString().slice(0, 10);
    const stale = [[1, 1, 'Nowy Rok'], [1, 6, 'Trzech Króli'], [5, 1, 'Święto Pracy'], [5, 3, 'Święto Konstytucji 3 Maja'],
                   [8, 15, 'Wniebowzięcie NMP'], [11, 1, 'Wszystkich Świętych'], [11, 11, 'Święto Niepodległości'],
                   [12, 25, 'Boże Narodzenie'], [12, 26, 'Drugi dzień Bożego Narodzenia']];
    if (rok >= 2025) stale.push([12, 24, 'Wigilia']);
    for (const [m, d, n] of stale) w[dzien(Date.UTC(rok, m - 1, d))] = n;
    const wn = wielkanoc(rok);
    for (const [p, n] of [[0, 'Wielkanoc'], [1, 'Poniedziałek Wielkanocny'], [49, 'Zielone Świątki'], [60, 'Boże Ciało']]) w[dzien(wn + p * 86400000)] = n;
    _swieta.set(rok, w);
    return w;
  }

  /* D71: czy harmonogram zlecenia stałego obejmuje dzień zakładu 'RRRR-MM-DD' — rodzaje codziennie, dni_tygodnia
     (co_tygodni od „od”), miesiecznie (dzień albo n-ty dzień tygodnia; 5 = ostatni), co_dni (od „od”), daty; od/do,
     pomin, bez_swiat. Bliźniak: dzien_harmonogramu w hala.py. */
  function dzienHarmonogramu(h, data) {
    h = h || {};
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data || '');
    if (!m) return false;
    const [r, mi, dz] = [+m[1], +m[2], +m[3]];
    const ms = Date.UTC(r, mi - 1, dz);
    const dt = (new Date(ms).getUTCDay() + 6) % 7 + 1;                           // poniedziałek = 1
    const msDaty = s => { const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return x ? Date.UTC(+x[1], +x[2] - 1, +x[3]) : NaN; };
    if (typeof h.od === 'string' && data < h.od) return false;
    if (typeof h.do === 'string' && data > h.do) return false;
    if ((h.pomin || []).includes(data)) return false;
    if (h.bez_swiat === true && swietaPL(r)[data]) return false;
    if (h.rodzaj === 'codziennie') return true;
    if (h.rodzaj === 'daty') return (h.daty || []).includes(data);
    if (h.rodzaj === 'co_dni') {
      const od = msDaty(h.od), co = parseInt(h.co, 10) || 1;
      return !isNaN(od) && (Math.round((ms - od) / 86400000) % co) === 0;
    }
    if (h.rodzaj === 'dni_tygodnia') {
      if (!(h.dni || []).includes(dt)) return false;
      if (Number.isInteger(h.co_tygodni) && h.co_tygodni > 1 && typeof h.od === 'string') {
        const od = msDaty(h.od);
        if (isNaN(od)) return false;
        const pnOd = od - ((new Date(od).getUTCDay() + 6) % 7) * 86400000, pn = ms - (dt - 1) * 86400000;
        return Math.round((pn - pnOd) / 604800000) % h.co_tygodni === 0;
      }
      return true;
    }
    if (h.rodzaj === 'miesiecznie') {
      const ostatni = new Date(Date.UTC(r, mi, 0)).getUTCDate();
      if (h.tydzien !== undefined && h.tydzien !== null) {
        if (dt !== h.dzien_tygodnia) return false;
        return h.tydzien === 5 ? dz + 7 > ostatni : Math.floor((dz - 1) / 7) + 1 === h.tydzien;
      }
      return dz === Math.min(parseInt(h.dzien_miesiaca, 10) || 1, ostatni);
    }
    return false;                                                                  // „reczny” — tylko „Zleć teraz”
  }

  /* D71: adresaci jednego wystąpienia [{dzial, osoba|null, sufiks}] — Panel liczy z tego „trafi do N”. dzialyKontraktu =
     kontrakt.stale.dzialy, ludzie = lista pracowników. Bliźniak: cele_stalego w hala.py. */
  function celeStalego(s, dzialyKontraktu, ludzie, slowniki, data) {
    s = s || {};
    const roleDz = new Map((dzialyKontraktu || []).map(d => [d.kod, d.role || []]));
    const lista = (Array.isArray(s.dzialy) ? s.dzialy.filter(d => typeof d === 'string') : []);
    if (!lista.length) lista.push(s.dzial);
    const wiele = lista.length > 1;
    const linia = s.linia && s.linia !== '*' ? s.linia : null;
    const poId = new Map((ludzie || []).map(p => [p.id, p]));
    const moze = id => { const p = poId.get(id); return !!p && p.aktywny !== false && !naUrlopie(slowniki, id, data); };
    const wDziale = (d, p) => (roleDz.get(d) || []).some(r => (p.role || []).includes(r));
    const wynik = [];
    if (s.kazdy === true) {
      const ids = [...poId.keys()].sort();
      for (const d of lista) for (const id of ids) {
        const p = poId.get(id);
        if (!wDziale(d, p) || !moze(id)) continue;
        if (linia && (p.linie || []).length && !p.linie.includes(linia)) continue;
        wynik.push({ dzial: d, osoba: id, sufiks: `${wiele ? `|d=${d}` : ''}|o=${id}` });
      }
    } else if (Array.isArray(s.wykonawcy) && s.wykonawcy.length) {
      for (const id of s.wykonawcy) {
        if (typeof id !== 'string' || !moze(id)) continue;
        wynik.push({ dzial: lista.find(d => wDziale(d, poId.get(id))) || lista[0], osoba: id, sufiks: `|o=${id}` });
      }
    } else {
      const osoba = s.wykonawca || null;
      if (osoba && !moze(osoba)) return [];                    // urlop albo wyłączone konto — jak hub (cele_stalego)
      for (const d of lista) wynik.push({ dzial: d, osoba, sufiks: wiele ? `|d=${d}` : '' });
    }
    return wynik.slice(0, 200);
  }

  /* D55: czy osoba ma urlop w dniu zakładu 'RRRR-MM-DD' (słownik urlopy: {osoba, od, do} — do włącznie).
     Bliźniak: na_urlopie w hala.py. */
  function naUrlopie(slowniki, osoba, data) {
    if (!osoba) return false;
    return Object.values((slowniki && slowniki.urlopy) || {}).some(u => u && u.osoba === osoba
      && String(u.od || '') <= data && data <= String(u.do || ''));
  }

  /* Urlopy zespołu — czyste funkcje wspólne dla Panelu (Administracja → Urlopy) i ekranu „Urlopy zespołu” w UR i KJ
     (wspolne/klient/urlopy.js; właściciel 2026-11-26: ten sam ekran, nie kopia). Do 26.11 leżały w panel/web/widok.js —
     PanelWidok.urlopyLista/urlopZFormularza/osobyDoUrlopow wołają te. Słownik `urlopy`: {osoba, od, do (włącznie), uwagi?}. */
  function dzienZakladu(ms) {
    const l = lokalny(ms), d = n => String(n).padStart(2, '0');
    return `${l.rok}-${d(l.miesiac)}-${d(l.dzien)}`;
  }
  /* Kto widzi ekran „Urlopy zespołu” w UR/KJ: kierownicy działów ze słownikiem urlopów (kontrakt: slowniki.urlopy.zapis) i Menedżer.
     Hub i tak pilnuje zapisu (R5: tylko osoby z własnego działu). */
  function mozeUrlopyZespolu(pracownik) {
    const role = (pracownik && pracownik.role) || [];
    return ['admin', 'kierownik_ur', 'kierownik_kj'].some(r => role.includes(r));
  }
  /* 14.12 (właściciel, jak iMAG): rodzaj urlopu/nieobecności — nowe, opcjonalne pole `rodzaj` wpisu (8 rodzajów z iMAG + L4; kody jak
     gk_rcp_baza.RODZAJE_URLOPU). Wpisy sprzed 14.12 bez rodzaju zostają bez zmian i pokazują kreskę. */
  const RODZAJE_URLOPU = [['wypoczynkowy', 'Urlop wypoczynkowy'], ['chorobowy', 'Urlop chorobowy'], ['okolicznosciowy', 'Urlop okolicznościowy'],
    ['na_zadanie', 'Urlop na żądanie'], ['bezplatny', 'Urlop bezpłatny'], ['macierzynski', 'Urlop macierzyński'], ['ojcowski', 'Urlop ojcowski'],
    ['wychowawczy', 'Urlop wychowawczy'], ['l4', 'L4 (zwolnienie lekarskie)']];
  const nazwaRodzajuUrlopu = kod => ((RODZAJE_URLOPU.find(([k]) => k === kod) || [])[1] || '');
  /* Lista (trwające i zaplanowane na górze, minione na dole). */
  function urlopyLista(slowniki, pracownicy, teraz) {
    const dzis = dzienZakladu(teraz);
    return Object.entries((slowniki && slowniki.urlopy) || {}).filter(([, u]) => u && u.osoba).map(([kod, u]) => {
      const p = (pracownicy || []).find(x => x.id === u.osoba);
      const stan = u.do < dzis ? 'minal' : u.od <= dzis ? 'trwa' : 'przyszly';
      return { kod, osoba: u.osoba, nazwa: p ? p.nazwa : u.osoba, od: u.od, do: u.do, uwagi: u.uwagi || '', stan,
               rodzaj: nazwaRodzajuUrlopu(u.rodzaj) ? u.rodzaj : '', rodzajNazwa: nazwaRodzajuUrlopu(u.rodzaj) || '—',
               opis: stan === 'trwa' ? 'Trwa' : stan === 'minal' ? 'Minął' : 'Zaplanowany' };
    }).sort((a, b) => ((a.stan === 'minal') - (b.stan === 'minal')) || a.od.localeCompare(b.od) || a.nazwa.localeCompare(b.nazwa, 'pl'));
  }
  /* R5 (2026-11-09, D82): komu ta osoba może wpisać urlop — kierownik zakładu i admin: wszyscy z działami hali; lider UR i kierownik KJ:
     tylko osoby z jego działu (hub: blad_urlopu_osoby). D97: Pracownik produkcji nie ma działu, ale urlop wpisuje mu kierownik zakładu. */
  function osobyDoUrlopow(pracownicy, ja, dzialy) {
    const wDzialach = (p) => (p.role || []).includes('pracownik_prod') || (p.role || []).some(r => (dzialy || []).some(d => (d.role || []).includes(r)));
    return (pracownicy || []).filter(p => p && p.aktywny !== false && wDzialach(p) && mozeUrlopOsoby(p, ja, dzialy))
      .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  }
  /* Formularz → {bledy, kod, wartosc}; kod wolny w słowniku (<osoba>-<od>[-n]). */
  function urlopZFormularza(f, slowniki) {
    const bledy = [];
    const data = t => /^\d{4}-\d{2}-\d{2}$/.test(String(t || ''));
    if (!f.osoba) bledy.push('Wybierz osobę.');
    if (!data(f.od) || !data(f.do)) bledy.push('Podaj daty od i do.');
    else if (f.do < f.od) bledy.push('Data „do” jest przed „od”.');
    const wartosc = { osoba: f.osoba, od: f.od, do: f.do };
    if (String(f.uwagi || '').trim()) wartosc.uwagi = String(f.uwagi).trim().slice(0, 500);
    if (f.rodzaj && nazwaRodzajuUrlopu(f.rodzaj)) wartosc.rodzaj = f.rodzaj;          // 14.12: bez rodzaju — wpis jak dotąd
    const zajete = new Set(Object.keys((slowniki && slowniki.urlopy) || {}));
    let kod = `${f.osoba}-${f.od}`, n = 2;
    while (zajete.has(kod)) kod = `${f.osoba}-${f.od}-${n++}`;
    return { bledy, kod, wartosc };
  }

  /* Licznik, który tyka na ekranie (przestój, czekanie na lidera): do godziny z sekundami („4 min 07 s”, „40 s”),
     bo „0 min” przez pierwszą minutę wygląda na zawieszony. Jednostki słowami (ocena UI 2026-10-12): „0:40” czytano
     jak godziny i minuty. Od godziny — jak formatCzasu. */
  function formatLicznika(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '—';
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s >= 3600) return formatCzasu(ms);
    if (s < 60) return `${s} s`;
    return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  }

  function formatCzasu(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '—';
    const min = Math.max(0, Math.floor(ms / 60000));
    const dni = Math.floor(min / 1440), godz = Math.floor((min % 1440) / 60), m = min % 60;
    if (dni) return `${dni} d ${godz} h`;
    if (godz) return `${godz} h ${String(m).padStart(2, '0')} min`;
    return `${m} min`;
  }

  const dwie = n => String(n).padStart(2, '0');

  /* Standard GK §1d pkt 6 (właściciel 16.12.2026, ostatecznie): JEDEN zapis daty w całej hali — zawsze z rokiem, bez „Dziś/Wczoraj”
     i bez przecinka: „16.12.2026 14:30”, sama data „16.12.2026”. Czas zakładu (lokalny). Ten sam zapis składa hub w Pythonie
     (powiadomienia, opisy). Argument „teraz” zostaje dla zgodności wywołań (nie zmienia wyniku). Eksporty mają własny format. */
  function dataGodzina(chwila, teraz, bezGodziny) {
    if (chwila === null || chwila === undefined || chwila === '') return '—';
    const t = typeof chwila === 'number' ? chwila : Date.parse(chwila);
    if (isNaN(t)) return '—';
    const l = lokalny(t);
    const dzien = `${dwie(l.dzien)}.${dwie(l.miesiac)}.${l.rok}`;
    return bezGodziny ? dzien : `${dzien} ${dwie(l.godz)}:${dwie(l.min)}`;
  }
  const dataDnia = (chwila, teraz) => dataGodzina(chwila, teraz, true);

  /* Termin zlecenia po ludzku, ten sam w Panelu i w ekranie działu (D31): „do 14:00 (za 25 min)”,
     „po terminie o 1 h 20 min”. Zawsze z pełną datą („do 02.10.2026 10:00”, §1d pkt 6). null = bez terminu. */
  function opisTerminu(termin, teraz) {
    if (termin === null || termin === undefined || termin === '') return null;
    const t = typeof termin === 'number' ? termin : Date.parse(termin);
    if (isNaN(t)) return null;
    const tms = typeof teraz === 'number' ? teraz : Date.now();
    const kiedy = dataGodzina(t, tms);   // §1d pkt 6 (właściciel 16.12): zawsze pełna data — „do 02.10.2026 10:00”
    if (t < tms) return { tekst: `po terminie o ${formatCzasu(tms - t)}`, po: true, kiedy };
    return { tekst: `do ${kiedy} (za ${formatCzasu(t - tms)})`, po: false, kiedy };
  }

  /* 'HH:MM' -> [g, m]; '24:00' = koniec doby. Bliźniak _hhmm w hala.py — ta sama reguła (tylko tekst, 1–2 cyfry ASCII,
     dwukropek, 2 cyfry; bez spacji i znaków), inaczej hub i telefon liczą różne zmiany (wektory: zmiany). */
  function hhmm(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(typeof t === 'string' ? t : '');
    if (!m || +m[1] > 24 || +m[2] > 59 || (+m[1] === 24 && +m[2] > 0)) return null;
    return [+m[1], +m[2]];
  }

  /* D95: plan zmian zakładu (słownik `plan_zmian`: klucze '1'–'7' = dzień tygodnia, pn = 1, i daty 'RRRR-MM-DD' z pierwszeństwem;
     wartość {zmiany: [nr], godziny?: {nr: {od, do}}}). Zmiana należy do dnia startu. Brak planu albo wpisu dla dnia = wszystkie
     zmiany słownika. Przy jakimkolwiek dniu tygodnia w planie święta ustawowe są domyślnie bez pracy (jawna data = praca w święto).
     `swieta = false` pomija regułę świąt (harmonogram z jawnymi datami albo z `bez_swiat: false`; godziny zmian).
     Bliźniaki: plan_dnia, zmiany_dnia, zmiany_planowe w gk_czas.py. */
  function planDnia(plan, data, swieta = true) {
    if (!plan || !Object.keys(plan).length) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data || '');
    if (!m) return null;
    const w = plan[data];
    if (w && Array.isArray(w.zmiany)) return w;
    if (swieta && ['1', '2', '3', '4', '5', '6', '7'].some(k => k in plan) && swietaPL(+m[1])[data]) return { zmiany: [] };
    const dt = (new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() + 6) % 7 + 1;
    const x = plan[String(dt)];
    return x && Array.isArray(x.zmiany) ? x : null;
  }

  function zmianyDnia(data, plan, zmiany) {
    const baza = zmiany && Object.keys(zmiany).length ? zmiany : ZMIANY_DOMYSLNE;
    const godziny = (planDnia(plan, data, false) || {}).godziny;
    if (!godziny || typeof godziny !== 'object') return baza;
    const wynik = Object.assign({}, baza);
    for (const [nr, g] of Object.entries(godziny)) {
      if (nr in wynik && g && hhmm(g.od) && hhmm(g.do)) wynik[nr] = Object.assign({}, wynik[nr], { od: g.od, do: g.do });
    }
    return wynik;
  }

  function zmianyWgStartu(zmiany) {
    return Object.entries(zmiany && Object.keys(zmiany).length ? zmiany : ZMIANY_DOMYSLNE)
      .map(([nr, z]) => [nr, hhmm(z && z.od), hhmm(z && z.do)]).filter(x => x[1] && x[2])
      .sort((a, b) => (a[1][0] * 60 + a[1][1]) - (b[1][0] * 60 + b[1][1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }

  function zmianyPlanowe(data, plan, zmiany, swieta = true) {
    const w = planDnia(plan, data, swieta);
    const nry = zmianyWgStartu(zmianyDnia(data, plan, zmiany)).map(x => x[0]);
    return w === null ? nry : nry.filter(nr => w.zmiany.includes(nr));
  }

  /* Wystąpienia zlecenia stałego, które ZACZYNAJĄ SIĘ danego dnia zakładu ('RRRR-MM-DD'): [{klucz, zmiana, start,
     termin}] (ISO UTC). Bliźniak hubu (hala.py → wystapienia_stale), który z tego robi zlecenia; Panel liczy tym
     „następne wystąpienie”. Puste „zmiany” = raz dziennie na start pierwszej zmiany doby; w krótszym miesiącu
     „31.” = ostatni dzień; termin „godzina” to najbliższa taka godzina po starcie (nocna zmiana — następny dzień).
     `zmiany_wg_dni` ({'6': ['I']}) podmienia `zmiany` dla tego dnia tygodnia (pusta lista = tego dnia nic); plan zakładu (D95)
     zawęża zmiany do pracujących tego dnia i podaje ich godziny. */
  function wystapieniaStale(kod, szablon, data, zmiany, plan) {
    const h = (szablon && szablon.harmonogram) || {};
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data || '');
    if (!m) return [];
    const [r, mi, dz] = [+m[1], +m[2], +m[3]];
    if (!dzienHarmonogramu(h, data)) return [];
    const dt = (new Date(Date.UTC(r, mi - 1, dz)).getUTCDay() + 6) % 7 + 1;
    const wgDni = h.zmiany_wg_dni && typeof h.zmiany_wg_dni === 'object' && !Array.isArray(h.zmiany_wg_dni) ? h.zmiany_wg_dni : null;
    const wpisDnia = wgDni ? wgDni[String(dt)] : undefined;
    const wybrane = (Array.isArray(wpisDnia) ? wpisDnia : (h.zmiany || [])).filter(z => typeof z === 'string');
    if (Array.isArray(wpisDnia) && !wybrane.length) return [];
    // Święto zeruje dzień planu tylko tam, gdzie harmonogram sam nie pyta o święta (jawne daty albo „pomijaj święta” = nie).
    const planowe = zmianyPlanowe(data, plan, zmiany, h.rodzaj !== 'daty' && h.bez_swiat !== false);
    const lista = zmianyWgStartu(zmianyDnia(data, plan, zmiany)).filter(x => planowe.includes(x[0]));
    const zm = wybrane.length ? lista.filter(z => wybrane.includes(z[0])) : lista.slice(0, 1);
    const t = (szablon && szablon.termin) || {};
    // Kilka razy w ciągu zmiany (2026-10-13): co_min minut od startu do końca zmiany; kolejne mają klucz „…|+<minuty>”.
    const co = Number.isInteger(h.co_min) && h.co_min > 0 ? h.co_min : 0;
    const zNaiwnego = n => { const d = new Date(n); return zLokalnego(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()); };
    const wynik = [];
    for (const [nr, [g1, m1], [g2, m2]] of zm) {
      const start0N = Date.UTC(r, mi - 1, dz, g1, m1);
      let koniecN = Date.UTC(r, mi - 1, dz, g2, m2);
      if (koniecN <= start0N) koniecN += 86400000;
      let przes = 0;
      for (;;) {
        const startN = start0N + przes * 60000;
        const start = zNaiwnego(startN);
        let termin;
        if (t.rodzaj === 'godzina') {
          const gm = hhmm(t.godzina);
          if (!gm) throw new Error(`zła godzina terminu '${t.godzina}'`);
          let tN = Date.UTC(r, mi - 1, dz, gm[0], gm[1]);
          while (tN <= startN) tN += 86400000;
          termin = zNaiwnego(tN);
        } else if (t.rodzaj === 'minuty') termin = start + (parseInt(t.minuty, 10) || 0) * 60000;
        else termin = zNaiwnego(koniecN);
        const wyst = { klucz: `${kod}|${data}|${wybrane.length ? nr : '-'}${przes ? `|+${przes}` : ''}`, zmiana: `${data}/${nr}`,
                       start: iso(start), termin: iso(termin) };
        // Okno „od–do” (2026-10-26, bliźniak hala.py): od godziny zakładu (najbliższej po starcie) albo N minut po starcie;
        // „od” nie wcześniej niż start i nie później niż termin — inaczej zlecenie jest bez okna.
        const ot = (szablon && szablon.okno_od) || {};
        let od = null;
        if (ot.rodzaj === 'godzina') {
          const gm = hhmm(ot.godzina);
          if (!gm) throw new Error(`zła godzina 'od' '${ot.godzina}'`);
          let oN = Date.UTC(r, mi - 1, dz, gm[0], gm[1]);
          while (oN < startN) oN += 86400000;
          od = zNaiwnego(oN);
        } else if (ot.rodzaj === 'minuty') od = start + (parseInt(ot.minuty, 10) || 0) * 60000;
        const granicaOd = wybrane.length ? Math.min(termin, zNaiwnego(koniecN)) : termin;     // zadanie zmianowe przepada z końcem zmiany
        if (od !== null && od > start && od < granicaOd) wyst.od = iso(od);
        wynik.push(wyst);
        przes += co;
        if (!co || start0N + przes * 60000 >= koniecN) break;
      }
    }
    return wynik;
  }

  /* Tekst ze skanera (kamera albo czytnik-klawiatura) -> co to jest.
     Kody systemu: HALA:M:WT-01 (maszyna), HALA:S:… (stanowisko), HALA:L:… (linia),
     HALA:P:… (identyfikator pracownika). Kody zastane szukamy w polu 'qr' słowników. */
  function odczytajKod(tekst, slowniki) {
    const t = String(tekst || '').trim();
    const rodzaje = { M: 'maszyny', S: 'stanowiska', L: 'linie', P: 'pracownik' };
    const m = /^HALA:([MSLP]):(.+)$/i.exec(t);
    if (m) {
      const sl = rodzaje[m[1].toUpperCase()];
      const wpis = sl === 'pracownik' ? null : ((slowniki || {})[sl] || {})[m[2]] || null;
      return { rodzaj: sl, kod: m[2], wpis, surowy: t };
    }
    for (const sl of ['maszyny', 'stanowiska', 'linie']) {
      for (const [kod, w] of Object.entries((slowniki || {})[sl] || {}))
        if (w && w.qr && w.qr === t) return { rodzaj: sl, kod, wpis: w, surowy: t };
    }
    return { rodzaj: null, kod: t, wpis: null, surowy: t };
  }

  /* Kod wpisany ręcznie w oknie skanera → tekst, jaki dałby skan naklejki. Pod kodem QR na naklejce jest wydrukowany sam
     kod („WT-01”, panel/web/etykiety.js), a odczytajKod rozumie tylko „HALA:M:WT-01” — przy nieczytelnej naklejce
     wpisany kod był „nie kodem maszyny” (test właściciela 2026-10-13, zlecenia ze skanem). Wielkość liter i spacje bez
     znaczenia; najpierw maszyny (od D51 na hali wiszą tylko ich naklejki), potem stanowiska i linie. Kod pełny, qr ze
     słownika, identyfikator osoby i nieznany tekst wracają bez zmian (błąd pokaże sprawdzenie). Ta sama reguła co
     kodZeSkanu w lider/web/widok.js i ur/web/widok.js. */
  const bezOdstepow = s => String(s || '').replace(/\s+/g, '').toUpperCase();
  const PRZEDROSTKI_KODU = { maszyny: 'M', stanowiska: 'S', linie: 'L' };
  /* Odmiana po liczebniku: „1 zapis czeka”, „3 zapisy czekają”, „5 zapisów czeka” (ta sama co lider/web/widok.js). */
  function liczebnik(n, jeden, kilka, wiele) {
    const d = Math.abs(n) % 100, j = Math.abs(n) % 10;
    const slowo = n === 1 ? jeden : (j >= 2 && j <= 4 && !(d >= 12 && d <= 14)) ? kilka : wiele;
    return `${n} ${slowo}`;
  }

  /* D64 (właściciel 2026-10-14: „jedno spójne środowisko”): pasek połączenia (KONTRAKT §9) — te same słowa w Liderze, UR
     i KJ (wcześniej „Wysyłanie… 3” / „Wysyłam: 3”, „3 czeka na wysłanie”, „w telefonie” także na komputerze).
     Panel (monitor) ma swój tekst „Brak połączenia od …”, ale tę samą odmianę i „Nie wysłane”. Czysta funkcja.
     → { klasa: ok|kolejka|brak-huba|offline|odrzucone, tekst }. */
  const czekaNaWyslanie = n => `${liczebnik(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie`;
  const nieWyslane = n => `Nie wysłane: ${n} — dotknij`;
  /* Właściciel 2026-12-14: „Nie chcę widzieć odrzuconych zapisów z telefonów nigdzie i nie informować o tym.” Jedyny wyjątek — autor na
     SWOIM urządzeniu w chwili odrzucenia dostaje ten jeden zwykły komunikat (bez wstęgi i bez licznika). Kto i kiedy — h.mojZapis(e). */
  const ZAPIS_NIE_WSZEDL = 'Ten zapis nie wszedł — zrób go jeszcze raz';
  /* Przegląd graficzny 2026-12-06 (W22): pusty ekran „Nie wysłane” pisał zielono „Wszystko wysłane”, gdy wstęga na dole mówiła
     „Brak sieci — 1 zapis czeka na wysłanie” (ekran pokazuje tylko zapisy ODRZUCONE). Gdy coś czeka w kolejce, mówi o tym zwykłym
     szarym napisem; zielone „Wszystko wysłane” tylko przy pustej kolejce. Czysta funkcja: kolejka = { moje, pliki } → { klasa, tekst }. */
  const pusteNieWyslane = kolejka => {
    const k = kolejka || {}, n = k.moje || 0, z = k.pliki || 0;
    if (!n && !z) return { klasa: 'pusto ok', tekst: 'Wszystko wysłane' };
    const co = [n ? czekaNaWyslanie(n) : '', z ? `${liczebnik(z, 'zdjęcie czeka', 'zdjęcia czekają', 'zdjęć czeka')}${n ? '' : ' na wysłanie'}` : ''].filter(Boolean).join(', ');
    return { klasa: 'pusto', tekst: `${co} — ${n + z === 1 ? (n ? 'wyśle się sam' : 'wyśle się samo') : 'wyślą się same'}, gdy wróci sieć` };
  };
  // Etap 3: zdjęcia w kolejce są widoczne („2 zdjęcia czekają”) — wcześniej pasek pokazywał „0 czeka”, a awaria szła bez zdjęcia.
  const zdjeciaCzekaja = n => liczebnik(n, 'zdjęcie czeka', 'zdjęcia czekają', 'zdjęć czeka');
  const zdjeciaNieWyslane = n => `Zdjęcia nie wysłane: ${n} — dotknij`;
  /* D4 (decyzja właściciela 8.12): na telefonie (komputer === false) wstęga krótko — „Bez sieci · 3 zapisy czekają”, „Brak serwera · 5 zapisów
     czeka” — żeby mieściła się w jednej linijce nad paskiem skanu; pełny tekst zostaje na komputerze i w Moje konto („Dane w tym urządzeniu”).
     Bez parametru (komputer nieustalony) — pełne zdania jak dotąd. */
  const czekaKrotko = n => liczebnik(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka');
  /* Ścieżki „Ustawienia → …” w tekstach (11.12). Na telefonie Panelu (≤ 820 px) Ustawienia leżą pod „Więcej” — każda ścieżka do nich
     dostaje „Więcej → ” („w Ustawieniach → X” → „w menu Więcej → Ustawienia → X”); na komputerze zostaje krótko. W GK Produkcja, UR i KJ
     „Więcej → Ustawienia” ma tylko „Moje konto” (zakres 'konto') — „(Ustawienia → Maszyny…)” w ich tekstach to Panel, bez zmian.
     „Panel → Ustawienia → …” (przed Ustawieniami już strzałka) nigdy się nie zmienia, więc drugie przejście niczego nie dokleja.
     ustawieniaPodWiecej → 'wszystkie' | 'konto' | false; sciezkaUstawien(tekst, zakres) — true = 'wszystkie'. */
  function ustawieniaPodWiecej(aplikacja, telefon) {
    if (aplikacja === 'lider' || aplikacja === 'ur' || aplikacja === 'kj') return 'konto';
    return aplikacja === 'panel' && telefon ? 'wszystkie' : false;
  }
  function sciezkaUstawien(tekst, zakres) {
    if (!zakres || typeof tekst !== 'string' || !/Ustawieni/.test(tekst)) return tekst;
    const cel = zakres === 'konto' ? '(?=\\s*Moje konto)' : '';
    return tekst.replace(new RegExp('(^|\\s)w(\\s+)Ustawieniach(\\s*→)' + cel, 'g'), (_, przed, odstep, dalej) => `${przed}w${odstep}menu Więcej → Ustawienia${dalej}`)
      .replace(new RegExp('(^|[^→\\s]\\s*)Ustawienia(\\s*→)' + cel, 'g'), (_, przed, dalej) => `${przed}Więcej → Ustawienia${dalej}`);
  }

  /* bezKolejki (test nocny 20.12): liczbę czekających zapisów pokazuje żółty pasek „Czeka na wysłanie” (HalaKonto.pasekCzeka, STYL-GK
     §9 — z „Wyślij”) — wstęga mówi wtedy tylko o połączeniu, bez drugiego „1 zapis czeka”. Bez opcji — jak dotąd. */
  function pasekPolaczenia({ zalogowany, polaczenie, kolejka, laska, komputer, zadzwon, bezKolejki } = {}) {
    const p = polaczenie || {}, k = kolejka || {}, n = bezKolejki ? 0 : (k.moje || 0);
    if (!zalogowany) return { klasa: 'ok', tekst: '' };
    const czesci = [];
    let klasa = 'ok';
    const krotko = komputer === false;
    // Dociąganie (sieć buforuje strumień, np. szybki tunel) to NIE brak połączenia — zmiany przychodzą co kilka sekund.
    const dociaga = !p.strumien && p.dociaganie && !p.blad;
    if (p.trybOffline) {
      // D78: zalogowano bez sieci (hasłem) — wyraźna wstęga: nic nie idzie do serwera, zapisy czekają w urządzeniu.
      klasa = 'offline';
      czesci.push(krotko ? `Bez sieci${n ? ` · ${czekaKrotko(n)}` : ''}`
        : `Tryb bez połączenia — ${n ? czekaNaWyslanie(n) : `zapisy zostają na tym urządzeniu`}` + ' · wyślą się po powrocie sieci');
    } else if (!p.online) {
      klasa = 'offline';
      czesci.push(krotko ? `Bez sieci${n ? ` · ${czekaKrotko(n)}` : ''}`
        : `Brak sieci — ${n ? czekaNaWyslanie(n) : `zapisy zostają na tym urządzeniu`}`);
    } else if (dociaga) {
      // R-5 (decyzja właściciela 2026-12-07): bez paska „Odświeżanie co kilka sekund” — odpytywanie działa po cichu; widać tylko
      // zapisy w drodze („Wysyłanie: N”), tak jak przy działającym strumieniu.
      if (n) { klasa = 'kolejka'; czesci.push(`Wysyłanie: ${n}`); }
    } else if (!p.strumien && !laska) {
      klasa = 'brak-huba';
      // Etap 3: urządzenie ma sieć, a serwer milczy — mówimy od kiedy i do kogo zadzwonić (zamiast ogólnego „brak połączenia”).
      if (krotko) czesci.push(`Brak serwera${p.bladOd ? ` od ${godzinaZakladu(p.bladOd)}` : ''}${n ? ` · ${czekaKrotko(n)}` : ''}`);
      else if (p.bladOd) czesci.push(`Serwer nie odpowiada od ${godzinaZakladu(p.bladOd)} — zadzwoń ${zadzwon || 'na UR'}${n ? ` · ${czekaNaWyslanie(n)}` : ''}`);
      else czesci.push(`Brak połączenia z serwerem${n ? ` — ${czekaNaWyslanie(n)}` : ''}`);
    } else if (n) {
      klasa = 'kolejka';
      czesci.push(`Wysyłanie: ${n}`);
    }
    if (k.pliki) { if (klasa === 'ok') klasa = 'kolejka'; czesci.push(zdjeciaCzekaja(k.pliki)); }
    // Właściciel 2026-12-14: odrzuconych zapisów i zdjęć NIE pokazujemy na pasku (żadnej wstęgi, liczby ani „dotknij”) — autor dostaje
    // jednorazowy dymek ZAPIS_NIE_WSZEDL w chwili odrzucenia, a do sprawdzenia zostaje cicha karta w Ustawieniach Panelu. Liczniki
    // k.odrzucone / k.plikiOdrzucone dalej liczy kolejka (dane w IndexedDB bez zmian), tylko tu ich nie wypisujemy.
    return { klasa, tekst: czesci.join(' · ') };
  }

  function kodZeSkanu(tekst, slowniki) {
    const t = String(tekst || '').trim();
    const k = odczytajKod(t, slowniki);
    if (k.rodzaj === 'pracownik' || k.wpis) return t;
    const m = /^HALA:([MSL]):(.+)$/.exec(bezOdstepow(t));
    const szukany = m ? m[2] : bezOdstepow(t);
    for (const r of Object.keys(PRZEDROSTKI_KODU).filter(x => !m || PRZEDROSTKI_KODU[x] === m[1])) {
      const kod = Object.keys((slowniki || {})[r] || {}).find(x => bezOdstepow(x) === szukany);
      if (kod) return `HALA:${PRZEDROSTKI_KODU[r]}:${kod}`;
    }
    return t;
  }

  // ---------------------------------------------------------------- limity czasu zapytań (etap 3, 2026-11-09)

  /* Telefon „z wifi, ale bez internetu” (hala bywa tak całymi godzinami) czeka na fetch bez końca: ekran logowania i start
     wiszą, a kolejka nie próbuje ponownie. Każde zapytanie do huba ma więc limit czasu — po nim to zwykły błąd sieci
     (TypeError z `limitCzasu: true`), czyli kolejka zostaje, a próba powtarza się za 20 s. Zapisy mają uuid i hub je
     deduplikuje, więc zapytanie, które hub zdążył przyjąć, a telefon już porzucił, nie zdubluje danych.
     Logowanie 12 s, zwykłe 10 s, listy stanu (do 5000 obiektów) 20 s, wysyłka pliku od 60 s w górę wg rozmiaru (limitPliku), pobranie pliku z /api/v1/eksport/ 10 min
     (2026-12-14: okno „Eksport” Panelu — hub odpowiada dopiero po zbudowaniu ZIP-a ze zdjęciami albo PDF-a, miesiąc zdjęć przez tunel
     potrafi przekroczyć minutę; przycisk mówi w tym czasie „Przygotowuję plik…”). */
  const LIMIT_ZAPYTANIA_MS = 10000, LIMIT_LOGOWANIA_MS = 12000, LIMIT_LISTY_MS = 20000, LIMIT_PLIKU_MS = 60000, LIMIT_EKSPORTU_MS = 600000;
  /* Recenzja 18.12: plik do 15 MB (WZ jako PDF/skan) w stałe 60 s nie zdąży na słabym łączu hali i wraca w kolejce bez końca.
     Limit jak w GK Strefa Płyt (limitCzasuZapytania): 15 s + 1 s na każde 50 KB, najwyżej 5 min; nigdy mniej niż dawne 60 s. */
  const LIMIT_PLIKU_MAKS_MS = 300000;
  function limitPliku(rozmiar) {
    const b = Number(rozmiar) > 0 ? Number(rozmiar) : 0;
    return Math.max(LIMIT_PLIKU_MS, Math.min(LIMIT_PLIKU_MAKS_MS, 15000 + Math.ceil(b / 50000) * 1000));
  }
  function limitZapytania(metoda, sciezka, extra, rozmiar) {
    if (extra && extra.limitMs > 0) return extra.limitMs;
    const m = String(metoda || 'GET').toUpperCase(), sc = String(sciezka || '');
    if (/^\/api\/v1\/(logowanie|ustaw-konto)(\?|$)/.test(sc)) return LIMIT_LOGOWANIA_MS;
    if (m === 'PUT' && sc.startsWith('/api/v1/pliki/')) return limitPliku(rozmiar);
    if (m === 'GET' && sc.startsWith('/api/v1/eksport/')) return LIMIT_EKSPORTU_MS;
    if (m === 'GET' && /^\/api\/v1\/(stan|zdarzenia|slowniki|kontrakt)(\/|\?|$)/.test(sc)) return LIMIT_LISTY_MS;
    return LIMIT_ZAPYTANIA_MS;
  }
  function bladLimitu(ms) {
    const e = new TypeError(`Serwer nie odpowiedział w ${Math.round(ms / 1000)} s`);
    e.limitCzasu = true;
    return e;
  }

  // ---------------------------------------------------------------- IndexedDB

  const NIE_ZAPISANO = 'NIE ZAPISANO — urządzenie nie zapisało tego w swojej pamięci (brak miejsca albo przeglądarka zamknęła bazę). '
    + 'Spróbuj jeszcze raz; jeśli się powtarza, zamknij aplikację i otwórz ją ponownie.';
  /* Błąd, po którym warto otworzyć bazę od nowa: przeglądarka (iOS po długim uśpieniu karty, czyszczenie pamięci) potrafi
     zamknąć połączenie z IndexedDB — kolejne transakcje rzucają InvalidStateError. */
  const bazaZamknieta = e => !!e && (e.name === 'InvalidStateError' || e.name === 'TransactionInactiveError'
    || /closing|closed|connection/i.test(String(e.message || '')));
  function bladZapisu(e) {
    const b = new Error(NIE_ZAPISANO);
    b.nieZapisano = true;
    b.przyczyna = e;
    return b;
  }

  function otworzBaze(nazwa) {
    return new Promise((ok, zle) => {
      const z = indexedDB.open(nazwa, 1);
      z.onupgradeneeded = () => {
        const db = z.result;
        // Każdy magazyn warunkowo — przy podniesieniu wersji istniejący rzuciłby ConstraintError.
        if (!db.objectStoreNames.contains('kolejka')) db.createObjectStore('kolejka', { keyPath: 'nr', autoIncrement: true });
        if (!db.objectStoreNames.contains('odrzucone')) db.createObjectStore('odrzucone', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pamiec')) db.createObjectStore('pamiec', { keyPath: 'klucz' });
        if (!db.objectStoreNames.contains('pliki')) db.createObjectStore('pliki', { keyPath: 'id' });
      };
      z.onsuccess = () => {
        const db = z.result;
        // Inna karta chce podnieść wersję bazy albo przeglądarka ją zamyka: oddajemy połączenie, żeby nie blokować (zapis
        // spróbuje otworzyć bazę od nowa — zapisBezpiecznie).
        db.onversionchange = () => { try { db.close(); } catch (e) { /* już zamknięta */ } };
        ok(db);
      };
      z.onerror = () => zle(z.error);
      z.onblocked = () => zle(new Error('Baza aplikacji jest zablokowana przez inną kartę — zamknij pozostałe karty z tą aplikacją.'));
    });
  }

  /* Czekamy na oncomplete TRANSAKCJI, nie na onsuccess żądania — żądanie melduje
     sukces przed zatwierdzeniem, a telefon wygaszony w tej szczelinie gubi zapis. */
  function dzialanie(db, magazyn, tryb, praca) {
    return new Promise((ok, zle) => {
      const t = db.transaction(magazyn, tryb);
      const z = praca(t.objectStore(magazyn));
      t.oncomplete = () => ok(z ? z.result : undefined);
      t.onerror = () => zle(t.error);
      t.onabort = () => zle(t.error || new Error('Zapis na tym urządzeniu przerwany'));
    });
  }

  // ---------------------------------------------------------------- zdjęcia

  /* Właściciel 21.12.2026: „pilnuj, żeby nikt nie mógł wysłać mi czarnego zdjęcia — dla mnie to jest oszukiwanie, oczekuję zdjęcia
     z czymś widocznym”. Po zmniejszeniu liczymy jasność Y = 0,299 R + 0,587 G + 0,114 B z pikseli miniatury: średnia poniżej progu =
     czarne / zakryty obiektyw, odchylenie poniżej progu = jednolite (ściana, plansza, palec na obiektywie). Progi w jednym miejscu —
     te same w GK Strefa Płyt (bliźniak). Ocena jest czystą funkcją (dane RGBA → wynik), żeby testy nie potrzebowały płótna. */
  const PROGI_ZDJECIA = { srednia: 28, odchylenie: 10, krok: 4, bok: 128 };
  const TEKST_ZDJECIE_NIC_NIE_WIDAC = 'Na zdjęciu nic nie widać — jest za ciemne albo jednolite. Zrób zdjęcie jeszcze raz, przy świetle, tak żeby było widać maszynę albo towar.';
  const KOD_ZDJECIE_NIC_NIE_WIDAC = 'zdjecie_nic_nie_widac';
  function ocenaZdjecia(dane, progi) {
    const p = Object.assign({}, PROGI_ZDJECIA, progi || {});
    const krok = Math.max(1, Math.floor(p.krok)) * 4;
    let n = 0, s = 0, s2 = 0;
    for (let i = 0; i + 2 < (dane ? dane.length : 0); i += krok) {
      const y = 0.299 * dane[i] + 0.587 * dane[i + 1] + 0.114 * dane[i + 2];
      s += y; s2 += y * y; n++;
    }
    if (!n) return { srednia: 0, odchylenie: 0, ok: false, powod: 'puste' };
    const srednia = s / n, odchylenie = Math.sqrt(Math.max(0, s2 / n - srednia * srednia));
    const powod = srednia < p.srednia ? 'ciemne' : odchylenie < p.odchylenie ? 'jednolite' : null;
    return { srednia, odchylenie, ok: !powod, powod };
  }
  function bladNicNieWidac() {
    const e = new Error(TEKST_ZDJECIE_NIC_NIE_WIDAC);
    e.kod = KOD_ZDJECIE_NIC_NIE_WIDAC;
    return e;
  }
  // Miniatura (najwyżej PROGI_ZDJECIA.bok px) z gotowego płótna → ocena. Przeglądarka, która nie odda pikseli (blokada odcisku palca),
  // nie blokuje zdjęcia — wtedy zostaje zapora serwera.
  function sprawdzWidocznosc(zrodlo) {
    let m = null;
    try {
      const sk = Math.min(1, PROGI_ZDJECIA.bok / Math.max(zrodlo.width, zrodlo.height));
      m = document.createElement('canvas');
      m.width = Math.max(1, Math.round(zrodlo.width * sk)); m.height = Math.max(1, Math.round(zrodlo.height * sk));
      const g = m.getContext('2d');
      g.drawImage(zrodlo, 0, 0, m.width, m.height);
      return ocenaZdjecia(g.getImageData(0, 0, m.width, m.height).data);
    } catch (e) {
      return null;
    } finally {
      if (m) { m.width = 0; m.height = 0; }
    }
  }

  async function zmniejszZdjecie(plik, maks, jakosc) {
    let obraz, adres = null;
    try {
      obraz = await createImageBitmap(plik, { imageOrientation: 'from-image' });
    } catch (e) {
      // Adres obrazka zwalniamy po narysowaniu (finally niżej) — bez tego każde zdjęcie z tej drogi (starsze Safari)
      // zostawało w pamięci strony do jej zamknięcia, a telefon lidera ma ją otwartą całą zmianę.
      adres = URL.createObjectURL(plik);
      obraz = await new Promise((ok, zle) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => { URL.revokeObjectURL(adres); zle(new Error('Nie da się odczytać zdjęcia (format HEIC? ustaw w aparacie „Najbardziej zgodne”)')); };
        img.src = adres;
      });
    }
    let c = null;
    try {
      const w = obraz.width, h = obraz.height;
      const skala = Math.min(1, maks / Math.max(w, h));
      c = document.createElement('canvas');
      c.width = Math.round(w * skala); c.height = Math.round(h * skala);
      c.getContext('2d').drawImage(obraz, 0, 0, c.width, c.height);
      const ocena = sprawdzWidocznosc(c);
      if (ocena && !ocena.ok) throw bladNicNieWidac();
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', jakosc));
      // Brak pamięci: toBlob oddaje null, a nie wyjątek — wcześniej dalej szło `blob.type` (TypeError „Cannot read properties of null”).
      if (!blob) throw new Error('Za mało pamięci w telefonie, żeby przetworzyć zdjęcie. Wyślij najpierw to, co już jest dodane, albo zamknij inne aplikacje i spróbuj jeszcze raz.');
      return blob;
    } finally {
      if (adres) URL.revokeObjectURL(adres);
      // Zwalniamy pamięć OD RAZU, nie czekając na GC: zdekodowane zdjęcie z aparatu (12 Mpx ≈ 48 MB) i płótno trzymane do końca
      // strony wyczerpywały pamięć telefonu po kilku zdjęciach z rzędu (Safari iOS ma łączny limit pamięci płócien — po nim
      // kolejne zdjęcia wychodziły puste albo z błędem, aż do ponownego uruchomienia aplikacji).
      try { if (obraz && typeof obraz.close === 'function') obraz.close(); } catch (e) { /* stara przeglądarka */ }
      if (c) { c.width = 0; c.height = 0; }
    }
  }

  // ---------------------------------------------------------------- klient

  function utworz(opcje) {
    // ciszaStrumieniaMs: po tylu ms bez żadnego bajtu (hub pinguje co 15 s) strumień uznajemy za martwy.
    // czekajWitajMs: hub wysyła „witaj” od razu po otwarciu; bez niego sieć zatrzymuje strumień (buforuje),
    // więc przechodzimy na dociąganie co dociaganieMs, a strumienia próbujemy znowu po ponowStrumienMs.
    // sprawdzAdresCoMs: najczęściej co tyle ms czytamy konfiguracja.json po błędach sieci (D33: adres tunelu się zmienia).
    // pamiec: nazwa pamięci w przeglądarce (IndexedDB hala-<pamiec>, klucze hala.<pamiec>.…), domyślnie = aplikacja.
    // Narzędzie, które loguje się do huba jako inna aplikacja (podgląd zdarzeń jako „panel”), musi mieć własną pamięć —
    // inaczej zabierało Panelowi na tym komputerze sesję, stan i kursor seq (wylogowanie podglądu wylogowywało Panel).
    // czekajNaglowkiMs (21.12): tyle najwyżej czekamy na samo otwarcie strumienia (nagłówki) — zapytanie, które utknęło w przeglądarce
    // (iPhone po powrocie z tła, kolejka połączeń), nie trzyma wstęgi „Brak serwera” bez końca; potem zwykła ponowna próba.
    const o = Object.assign({ aplikacja: null, pamiec: null, typy: [], dni: 3, hub: null, ciszaStrumieniaMs: 45000,
                              czekajWitajMs: 5000, dociaganieMs: 4000, ponowStrumienMs: 300000, czekajNaglowkiMs: 15000,
                              sprawdzAdresCoMs: 30000 }, opcje || {});
    if (!o.aplikacja) throw new Error('Hala.utworz: podaj aplikacja');
    if (!o.bezHandleraBledow) pilnujBledow();
    const nazwaPamieci = o.pamiec || o.aplikacja;
    const ls = bezpiecznyLocalStorage();
    const sluchacze = {};
    const stanSerwera = new Map();       // 'typ|id' -> obiekt (ostatni stan z huba)
    let db = null, hub = '', token = null, seq = 0, synchronizuje = false, strumienAktywny = false;
    let przesuniecieZegara = 0, kolejkaCache = [], widok = null;
    const wDrodze = new Set();                        // id zdarzeń z paczki, która wyszła (Cofnij nie wycofa ich z kolejki — etap 6c)
    /* Epoka bazy (etap 2): hub nadaje ją bazie, a przywrócenie z kopii (hala.py --przywroc) — nową. Inna epoka = inna
       historia zdarzeń: kursor seq z telefonu nic już nie znaczy (kopia ma mniej zdarzeń, a nowe dostaną numery, które
       telefon „już widział” i pominąłby po cichu). Wtedy pełne wczytanie — także na monitorze z sesją na 90 dni, który
       inaczej nigdy go nie robi. Telefon bez zapamiętanej epoki (klient sprzed 0.10.0) wczyta wszystko raz. */
    let epoka = null;
    const innaEpoka = e => typeof e === 'string' && e !== '' && e !== epoka;

    const h = {
      aplikacja: o.aplikacja, pracownik: null, kontrakt: null, slowniki: {}, pracownicy: [],
      // dociaganie: strumień zatrzymany przez sieć, zmiany przychodzą co kilka sekund (nie „na żywo”, ale nie brak połączenia).
      polaczenie: { online: navigator.onLine, strumien: false, dociaganie: false, ostatniaSynchronizacja: null, blad: null, bladPlikow: null, bladOd: null },
      wersja: WERSJA_KLIENTA,
    };

    // Błąd z serwera ze ścieżką do „Moje konto” — po drodze tej aplikacji (pod „Więcej” w GK Produkcja, UR, KJ i w Panelu na telefonie).
    const tekstHuba = t => sciezkaUstawien(t, ustawieniaPodWiecej(o.aplikacja,
      !!(typeof global.matchMedia === 'function' && global.matchMedia('(max-width: 820px)').matches)));

    // --- zdarzenia dla aplikacji
    h.na = (nazwa, fn) => { (sluchacze[nazwa] = sluchacze[nazwa] || new Set()).add(fn); return () => sluchacze[nazwa].delete(fn); };
    function emituj(nazwa, szczegoly) {
      if (nazwa === 'sesja' || nazwa === 'start') oznaczPodglad();
      for (const fn of sluchacze[nazwa] || []) { try { fn(szczegoly); } catch (e) { console.error(e); } }
    }

    // --- pamięć
    const pamiec = {
      czytaj: k => dzialanie(db, 'pamiec', 'readonly', s => s.get(k)).then(w => (w ? w.wartosc : undefined)),
      zapisz: (k, v) => dzialanie(db, 'pamiec', 'readwrite', s => s.put({ klucz: k, wartosc: v })),
      usun: k => dzialanie(db, 'pamiec', 'readwrite', s => s.delete(k)),
    };
    let zapisStanuTimer = null;
    function zapiszStanPozniej() {
      clearTimeout(zapisStanuTimer);
      zapisStanuTimer = setTimeout(zapiszStanTeraz, 400);
    }
    // Kursor seq dopiero PO udanym zapisie stanu: gdy duży zapis stanu padnie (brak miejsca), a seq by przeszedł, po przeładowaniu
    // telefon miałby stary stan z nowym kursorem — dociąganie od `po=seq` pominęłoby brakujące zmiany (monitor nie robi pełnego
    // wczytania). seq z tej samej chwili co stan. Klucze i format bez zmian.
    function zapiszStanTeraz() {
      clearTimeout(zapisStanuTimer);
      const s = seq;
      return pamiec.zapisz('stan', Array.from(stanSerwera.values())).then(() => pamiec.zapisz('seq', s)).catch(console.error);
    }

    // --- adres huba: opcja > ręczne nadpisanie > konfiguracja.json obok aplikacji (GitHub Pages) > ten sam adres
    /* Na GitHub Pages (D33) aplikacja leży pod stałym adresem, a hub pod adresem tunelu, który zmienia się po każdym
       restarcie komputera w biurze. Hub sam wpisuje nowy adres do konfiguracja.json obok aplikacji — tu go czytamy:
       przy starcie i po kolejnych błędach sieci (sprawdzAdresHuba). Na samym hubie pliku nie ma (404) — zostaje
       ten sam adres. zrodloHuba mówi, czy wolno adres zmieniać sami (opcja i ręczne nadpisanie — nie). */
    let zrodloHuba = 'ten-sam';
    async function czytajKonfiguracje(limitMs) {
      if (typeof location === 'undefined' || typeof URL === 'undefined') return null;
      const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const zegar = stop ? setTimeout(() => stop.abort(), limitMs) : null;
      try {
        // ?t=…: Pages stoi za pamięcią podręczną (CDN, do 10 min) — bez tego po restarcie tunelu telefon dostawałby
        // jeszcze stary adres, mimo cache: 'no-store' po stronie przeglądarki.
        const r = await fetch(new URL('../konfiguracja.json?t=' + Date.now(), location.href).href,
                              { cache: 'no-store', signal: stop ? stop.signal : undefined });
        if (!r.ok) return null;
        const k = await r.json();
        return k && typeof k.hub === 'string' && /^https?:\/\//.test(k.hub) ? k.hub.replace(/\/$/, '') : null;
      } catch (e) { return null; /* offline albo brak pliku */ }
      finally { if (zegar) clearTimeout(zegar); }
    }
    async function ustalHub() {
      if (o.hub !== null) { zrodloHuba = 'opcja'; return o.hub.replace(/\/$/, ''); }
      const reczny = ls && ls.getItem('hala.hub');
      if (reczny) { zrodloHuba = 'reczny'; return reczny.replace(/\/$/, ''); }
      const z = await czytajKonfiguracje(2500);
      if (z) { await pamiec.zapisz('hub', z); zrodloHuba = 'konfiguracja'; return z; }
      const zapamietany = await pamiec.czytaj('hub');
      zrodloHuba = zapamietany ? 'pamiec' : 'ten-sam';
      return zapamietany ? zapamietany.replace(/\/$/, '') : '';
    }

    /* Błędy sieci liczymy po kolei; od drugiego z rzędu (jedno mrugnięcie wifi to nie powód) pytamy plik adresu —
       nie częściej niż co o.sprawdzAdresCoMs (30 s), bo przy prawdziwym braku sieci pytalibyśmy w kółko. Nowy adres:
       zapis w pamięci telefonu, strumień od nowa pod nowym adresem, kolejka jedzie dalej (to ta sama IndexedDB —
       źródło aplikacji się nie zmienia, zmienia się tylko adres huba). */
    let bledySieci = 0, ostatnieSprawdzenie = 0, sprawdzanie = null, synchronizujPonownie = false;
    function bladSieci() {
      bledySieci++;
      // Od kiedy serwer nie odpowiada (pasek: „Serwer nie odpowiada od 14:32 — zadzwoń na UR”); kasuje je pierwsza dobra odpowiedź.
      if (!h.polaczenie.bladOd) h.polaczenie.bladOd = Date.now();
      if (bledySieci >= 2) h.sprawdzAdresHuba().catch(() => {});
    }
    /* Odpowiedź, która nie przyszła od huba: brak JSON-a przy 404/5xx (Cloudflare 530/1033 po zgaszonym tunelu,
       502 bramy, strona 404 GitHub Pages przy pustym adresie). Hub zawsze odpowiada JSON-em {"blad": …}. */
    const toNieHub = (status, dane) => status === 530 || (!dane && (status === 404 || status >= 500));

    function podajHubWorkerowi(rej) {
      if (rej && rej.active) rej.active.postMessage({ typ: 'hala-push-hub', hub: hub || location.origin });
    }

    h.sprawdzAdresHuba = async wymus => {
      if (zrodloHuba === 'opcja' || zrodloHuba === 'reczny') return false;
      if (sprawdzanie) return sprawdzanie;
      if (!wymus && Date.now() - ostatnieSprawdzenie < o.sprawdzAdresCoMs) return false;
      ostatnieSprawdzenie = Date.now();
      sprawdzanie = (async () => {
        const nowy = await czytajKonfiguracje(5000);
        if (!nowy || nowy === hub) return false;
        const stary = hub;
        hub = nowy; zrodloHuba = 'konfiguracja'; bledySieci = 0;
        // Sygnał razem ze zmianą adresu (bez await pomiędzy): kto zobaczy nowy adres, widzi też zdarzenie „hub”.
        emituj('hub', { stary, nowy });
        await pamiec.zapisz('hub', nowy);
        przerwijBiezacyStrumien();                     // strumień do starego adresu — od nowa pod nowym, bez czekania
        // Trwająca wysyłka idzie jeszcze pod stary adres i padnie — kolejka rusza pod nowy zaraz po niej, nie za 20 s.
        if (synchronizuje) synchronizujPonownie = true; else h.synchronizuj();
        // Service worker pyta hub o treść powiadomień sam — niech zna nowy adres od razu.
        try { if (pushMozliwy()) podajHubWorkerowi(await navigator.serviceWorker.getRegistration()); } catch (e) { /* bez workera */ }
        return true;
      })();
      try { return await sprawdzanie; } finally { sprawdzanie = null; }
    };

    function urzadzenie() {
      let u = ls && ls.getItem('hala.urzadzenie');
      if (!u) { u = uuid(); if (ls) ls.setItem('hala.urzadzenie', u); }
      return u;
    }

    async function api(metoda, sciezka, cialo, extra) {
      const nag = Object.assign({ 'X-Hala-Urzadzenie': urzadzenie() }, (extra && extra.naglowki) || {});
      const tokenZapytania = token;
      if (tokenZapytania) nag.Authorization = 'Bearer ' + tokenZapytania;
      let body = cialo;
      if (cialo !== undefined && !(cialo instanceof Blob)) { nag['Content-Type'] = 'application/json'; body = JSON.stringify(cialo); }
      const t0 = Date.now();
      let r, dane = null;
      // Limit czasu (etap 3): AbortController przerywa też czytanie treści odpowiedzi, więc zegar zdejmujemy dopiero po r.json().
      const limit = limitZapytania(metoda, sciezka, extra, typeof Blob !== 'undefined' && cialo instanceof Blob ? cialo.size : 0);
      const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const zegar = stop ? setTimeout(() => stop.abort(), limit) : null;
      try {
        try { r = await fetch(hub + sciezka, { method: metoda, headers: nag, body, cache: 'no-store', signal: stop ? stop.signal : undefined }); }
        catch (e) { bladSieci(); throw (stop && stop.signal.aborted ? bladLimitu(limit) : e); }
        try { dane = await r.json(); } catch (e) { dane = null; if (stop && stop.signal.aborted) { bladSieci(); throw bladLimitu(limit); } }
      } finally { clearTimeout(zegar); }
      if (toNieHub(r.status, dane)) bladSieci(); else { bledySieci = 0; h.polaczenie.bladOd = null; }
      if (dane && dane.czas_serwera) ustawZegar(Date.parse(dane.czas_serwera) - (t0 + Date.now()) / 2);
      // 401 dotyczy sesji, z którą zapytanie wyszło. Spóźniona odpowiedź na zapytanie osoby,
      // która już wyszła, nie może wylogować następnej osoby na tym samym telefonie.
      if (r.status === 401 && tokenZapytania && token === tokenZapytania && !(extra && extra.bezSesji)) { await utracSesje(dane); }
      // odHuba: odpowiedź to JSON huba ({"blad": …}). 4xx BEZ niego to bramka po drodze (Cloudflare, proxy), nie decyzja
      // huba — wysyłka pliku traktuje to jak błąd sieci i ponawia, zamiast odrzucić plik na zawsze.
      // powod: pole „kod” huba (D43: wymagane_haslo, zly_pin, stara_wersja…) — e.kod zostaje kodem HTTP jak dotąd.
      if (!r.ok) { const e = new Error(tekstHuba((dane && dane.blad) || `HTTP ${r.status}`)); e.kod = r.status; e.odHuba = !!(dane && typeof dane === 'object');
        e.powod = (dane && typeof dane.kod === 'string') ? dane.kod : null;
        if (dane && typeof dane.wejscie === 'string') e.wejscie = dane.wejscie;   // 403 inne_wejscie: wejście GK Produkcja, które wpuszcza osobę
        throw e; }
      return dane;
    }

    /* dane — odpowiedź huba (JSON) przy 401: D113 „koniec zmiany Magazynu” niesie komunikat dla ekranu logowania (konto.js). */
    let konczeZmiane = false;            // D113: trwa ostatnia wysyłka kolejki tokenem, który właśnie stracił prawo
    async function utracSesje(dane) {
      const komunikat = dane && dane.kod === KOD_POZA_ZMIANA_MAGAZYNU && typeof dane.blad === 'string' ? dane.blad : null;
      if (konczeZmiane) return;          // 401 w trakcie ostatniej wysyłki — token zdejmie ta wysyłka, gdy skończy
      if (komunikat && token && db && h.pracownik) {
        /* D113: koniec zmiany Magazynu. Zanim token zniknie — ostatnia wysyłka kolejki TYM tokenem: hub przyjmuje zapisy sprzed granicy
           (późniejsze pomija bez wyniku, więc zostają w kolejce) i ich zdjęcia. Inaczej zapis z 14:59 przy słabym zasięgu czekałby
           do następnej zmiany tej osoby. */
        konczeZmiane = true;
        const mojToken = token, ja = h.pracownik.id;
        const innaOsoba = () => token !== mojToken;
        try { await wyslijZdarzenia(ja, innaOsoba, false); } catch (e) { /* 401: nic więcej sprzed granicy — reszta czeka w kolejce */ }
        try { await wyslijPliki(ja, innaOsoba, false); } catch (e) { /* pliki czekają w telefonie */ }
        konczeZmiane = false;
        if (token !== mojToken) return;  // w międzyczasie zalogował się ktoś inny — jego sesji nie ruszamy
      }
      token = null;
      await pamiec.usun('token');
      emituj('sesja', komunikat ? { zalogowany: false, pracownik: h.pracownik, komunikat, kod: KOD_POZA_ZMIANA_MAGAZYNU }
        : { zalogowany: false, pracownik: h.pracownik });
    }

    // --- widok = stan huba + zdarzenia z kolejki (optymistycznie)
    function przeliczWidok() {
      widok = new Map(stanSerwera);
      if (!h.kontrakt) return;
      for (const w of kolejkaCache) {
        const zd = w.zd;
        const spec = h.kontrakt.zdarzenia[zd.typ];
        if (!spec) continue;
        const klucz = spec.obiekt + '|' + zd.obiekt;
        const [nowy, konflikt] = zastosuj(h.kontrakt, widok.get(klucz) || null,
          Object.assign({ autor: w.autor, aplikacja: o.aplikacja }, zd));
        if (nowy && !konflikt) widok.set(klucz, Object.assign(nowy, { _oczekuje: true, numer: (widok.get(klucz) || {}).numer || null,
          etykieta: ((h.kontrakt.obiekty[nowy.typ] || {}).statusy || {})[nowy.status] || nowy.status }));
      }
    }

    h.obiekty = (typ, filtr) => {
      if (!widok) przeliczWidok();
      const lista = [];
      for (const [k, v] of widok) if (k.startsWith(typ + '|') && (!filtr || filtr(v))) lista.push(v);
      return lista.sort((a, b) => String(b.zmieniono).localeCompare(String(a.zmieniono)));
    };
    h.obiekt = (typ, id) => { if (!widok) przeliczWidok(); return widok.get(typ + '|' + id) || null; };
    /* Pełna historia obiektu (wszystkie jego zdarzenia) — tylko z sieci, na żądanie. */
    h.historia = async (typ, id) =>
      (await api('GET', `/api/v1/stan/${encodeURIComponent(typ)}/${encodeURIComponent(id)}?historia=1`)).obiekt.historia;
    /* Zapytanie do trasy rozszerzenia własnej aplikacji (<app>/serwer/rozszerzenie.py, KONTRAKT §7.1),
       np. hala.zapytaj('GET', '/api/v1/ur/kpi?od=…'). Tylko z siecią, bez kolejki — to odczyt albo
       polecenie, a nie fakt z hali (fakty idą przez hala.zapisz). Błąd huba rzuca Error z .kod jak reszta. */
    /* E2 (1.50.0): przedrostki tras modułów dostępnych roli osoby (modulyOsoby) — własna aplikacja zawsze, np. kierownik UR
       w Panelu także /api/v1/ur/…; uprawnienie i tak sprawdza hub (role trasy rozszerzenia). */
    const przedrostkiModulow = () => modulyOsoby(h.pracownik, o.aplikacja, h.kontrakt).map(m => `/api/v1/${m}/`);
    /* 22.12.2026 (właściciel): wersja wydania serwera GK z GET /api/v1/info → wydanie („2026.12.22-1018”) — „wersja 22.12.2026” na dole
       menu (HalaAktualizacja.wpiszWersje). Jedno zapytanie na stronę (wynik w pamięci); błąd sieci → '' i następne wołanie pyta jeszcze raz.
       Stary hub bez pola → ''. Nic nie zapisuje w pamięci telefonu. */
    let wydanieSerwera = null;
    h.wydanie = () => {
      if (!wydanieSerwera) {
        wydanieSerwera = api('GET', '/api/v1/info', undefined, { bezSesji: true })
          .then(d => (d && typeof d.wydanie === 'string' ? d.wydanie : ''), () => { wydanieSerwera = null; return ''; });
      }
      return wydanieSerwera;
    };
    h.zapytaj = (metoda, sciezka, cialo) => {
      const wlasna = `/api/v1/${o.aplikacja}/`;
      // „..” przeglądarka rozwija przed wysłaniem — /api/v1/ur/../admin/… trafiłoby poza rozszerzenie.
      if (typeof sciezka !== 'string' || !przedrostkiModulow().some(p => sciezka.startsWith(p)) || /\/\.\.?(\/|$|\?)|\/\//.test(sciezka))
        return Promise.reject(new Error(`hala.zapytaj: tylko trasy rozszerzenia tej aplikacji (${wlasna}…)`));
      return api(metoda, sciezka, cialo);
    };
    /* Obiekty z huba za okres dłuższy niż pamięć aplikacji (D55/D56: Panel — zamknięte zlecenia do 90 dni, statystyki osób,
       próby jakościowe): GET /api/v1/stan/<typ>?od=&aktywne=&limit=. Tylko odczyt, tylko z siecią. */
    h.pobierzStan = (typ, parametry) => {
      if (typeof typ !== 'string' || !/^[a-z_]+$/.test(typ)) return Promise.reject(new Error('hala.pobierzStan: zły typ obiektu'));
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(parametry || {})) if (['od', 'aktywne', 'linia', 'limit'].includes(k) && v !== undefined && v !== null) q.set(k, String(v));
      return api('GET', `/api/v1/stan/${typ}${q.toString() ? `?${q}` : ''}`);
    };
    /* Etap 6a: zgłoszenia zalogowanej osoby z serwera (awarie i nieprawidłowości, otwarte + zamknięte z ostatnich dni).
       Tylko z siecią; serwer oddaje wyłącznie własne. Ekran łączy to z widokiem telefonu (Hala.wierszeMoichZgloszen). */
    h.mojeZgloszenia = async dni => (await api('GET', `/api/v1/ja/zgloszenia${dni ? `?dni=${encodeURIComponent(dni)}` : ''}`)).zgloszenia || [];
    /* D98: „Moje wyniki” — zlecenia tej osoby od `od` (ISO) z serwera: {zlecenia, ucieto, razem, pokazano}. Serwer oddaje wyłącznie
       zlecenia, nad którymi pracowała zalogowana osoba, i tylko pola potrzebne do liczenia (HalaWyniki). Tylko z siecią. */
    h.mojeZlecenia = (od, opcje) => api('GET', `/api/v1/ja/zlecenia?od=${encodeURIComponent(od)}${opcje && opcje.tytuly ? '&tytuly=1' : ''}`);
    /* Decyzja właściciela 10.12: „Moje wyniki” — sam procent „Zadania w terminie” działów zalogowanej osoby za [od, do) (ISO), liczony na
       serwerze (bez nazwisk; cudzych zadań pracownik nie dostaje): {dzialy: [{kod, nazwa, proc}]}. Starszy serwer — 404. Tylko z siecią. */
    h.wynikiDzialu = (od, do_) => api('GET', `/api/v1/ja/wyniki-dzialu?od=${encodeURIComponent(od)}&do=${encodeURIComponent(do_)}`);
    // Właściciel 19.12: KPI — moje i zespołu (kogo widać, liczy serwer z ról sesji).
    h.kpiZespolu = (od, do_) => api('GET', `/api/v1/ja/kpi-zespolu?od=${encodeURIComponent(od)}&do=${encodeURIComponent(do_)}`);
    /* D57: aplikacje osoby z adresami do kodów QR (Moje konto → 📱 Aplikacje na telefon). */
    h.aplikacje = () => api('GET', '/api/v1/aplikacje');
    /* Wydanie 6 (właściciel 17.12: „Role — kto ma do czego dostęp”): role z JEDNEGO źródła w hubie. rolaMoja — każdy zalogowany,
       tylko swoje role (opis, aplikacje GK) do „Moje konto”; macierzRol — Menedżer, Prezes, Kierownik zakładu (inni: 403) — opisy
       wszystkich ról i tabele GK Strefa Płyt i GK Flota do Ustawienia → Role i uprawnienia. Tylko odczyt. */
    h.rolaMoja = async () => (await api('GET', '/api/v1/role/moja')).role || [];
    h.macierzRol = () => api('GET', '/api/v1/role/macierz');
    /* Personalizacja (2026-12-10; od 11.12 cztery aplikacje hali): wygląd zapisany na koncie zalogowanej osoby — {motyw, tryb, tekst}
       albo null (konto jeszcze nic nie zapisało). Serwer zawsze bierze konto z sesji, więc cudzego wyglądu nie da się ruszyć. */
    h.wygladKonta = async () => (await api('GET', '/api/v1/konto/wyglad')).wyglad || null;
    h.zapiszWygladKonta = async w => (await api('PUT', '/api/v1/konto/wyglad',
      { motyw: w && w.motyw, tryb: w && w.tryb, tekst: w && w.tekst })).wyglad;
    /* Trasy administracji huba (/api/v1/admin/…: pracownicy, odblokowanie konta) — ekran administracji w Panelu.
       Uprawnienie sprawdza hub (tylko rola admin); tu pilnujemy tylko, żeby metoda nie była furtką do innych tras. */
    h.admin = (metoda, sciezka, cialo) => {
      if (typeof sciezka !== 'string' || !sciezka.startsWith('/api/v1/admin/') || /\/\.\.?(\/|$|\?)|\/\//.test(sciezka))
        return Promise.reject(new Error('hala.admin: tylko trasy /api/v1/admin/…'));
      return api(metoda, sciezka, cialo);
    };
    /* Zmiana własnego hasła (D43 §4): obecne hasło + nowe. Hub kończy inne sesje i zaufanie WSZYSTKICH urządzeń osoby,
       a to urządzenie dostaje nowy znacznik (16 h) — zapisujemy go od razu. */
    h.zmienHaslo = async (stare, nowe) => {
      const r = await api('POST', '/api/v1/zmien-haslo', { stare: String(stare || ''), nowe: String(nowe || ''), offline: offlineMozliwy() });
      if (r && r.znacznik && h.pracownik) przepiszZnacznik(r, [h.pracownik.nazwa, h.pracownik.id]);
      // D78: nowy znacznik i nowe hasło — nowy weryfikator bez sieci (stare hasło bez sieci już nie wpuści).
      if (r && h.pracownik) await zapamietajOffline(Object.assign({ pracownik: h.pracownik }, r), [h.pracownik.nazwa, h.pracownik.id]);
      return r;
    };
    /* Zestawienie CSV z huba (GET /api/v1/eksport/<rodzaj>.csv?od=&do=) jako plik w urządzeniu. Plik idzie z tokenem
       w nagłówku (nie w adresie — adres zostaje w historii i dziennikach), więc fetch → blob → link „download”.
       Tylko z siecią: bez niej rzuca błąd jak każde zapytanie (aplikacja mówi „potrzebne połączenie z hubem”). */
    /* opcje.tylkoDane (2026-12-10, decyzja 4): bez zapisu pliku — oddaje { nazwa, tekst }, z którego Panel robi Excel, PDF albo Word
       (GKPliki); ten sam adres, ten sam token w nagłówku i te same błędy co zwykłe pobranie CSV. */
    /* Kamery (2026-12-14, gk-kamery.js): obraz z kamery — klatka (małe MP4) albo strumień na żywo — jako surowa odpowiedź fetch, z tokenem
       w nagłówku (nigdy w adresie). Tylko /api/v1/<aplikacja>/kamery/<id>/(klatka|na-zywo). Błąd huba rzuca Error z .kod jak api();
       opcje.signal przerywa strumień (zamknięte okno podglądu). Bez limitu czasu: strumień trwa, dopóki ktoś ogląda. */
    h.kamera = async (sciezka, opcje) => {
      // E2 (1.50.0): kamery modułu dostępnego roli (dziś tylko /api/v1/panel/kamery/ — Kierownik zakładu i zarząd), z każdego wejścia.
      const wlasne = przedrostkiModulow().map(p => p + 'kamery/');
      // Wyjątek: klatka z Ustawień → Kamery (podgląd kanału przed włączeniem; hub wpuszcza tylko administratora).
      const zUstawien = typeof sciezka === 'string' && /^\/api\/v1\/admin\/kamery\/[0-9a-f]{8,32}\/klatka$/.test(sciezka);
      if (!zUstawien && (typeof sciezka !== 'string' || !wlasne.some(p => sciezka.startsWith(p)) || !/^\/api\/v1\/[a-z]+\/kamery\/[0-9a-f]{8,32}\/(klatka|na-zywo)(\?jakosc=hd)?$/.test(sciezka)))
        throw new Error('hala.kamera: tylko obraz kamery własnej aplikacji');
      const nag = { 'X-Hala-Urzadzenie': urzadzenie() };
      const tokenZapytania = token;
      if (tokenZapytania) nag.Authorization = 'Bearer ' + tokenZapytania;
      let r;
      try { r = await fetch(hub + sciezka, { method: 'GET', headers: nag, cache: 'no-store', signal: opcje && opcje.signal }); }
      catch (e) { if (!(e && e.name === 'AbortError')) bladSieci(); throw e; }
      if (!r.ok) {
        let dane = null;
        try { dane = await r.json(); } catch (e) { dane = null; }
        if (toNieHub(r.status, dane)) bladSieci();
        if (r.status === 401 && tokenZapytania && token === tokenZapytania) await utracSesje(dane);
        const e = new Error(tekstHuba((dane && dane.blad) || `HTTP ${r.status}`)); e.kod = r.status; e.odHuba = !!(dane && typeof dane === 'object');
        throw e;
      }
      return r;
    };
    /* 1.49.0 (właściciel 17.12): zdjęcie WZ Spedytora w GK Produkcja → Spedycja. Obraz z tokenem w nagłówku (nigdy w adresie) jako Blob —
       ekran robi z niego adres URL.createObjectURL. Tylko /api/v1/lider/spedycja/zdjecie/<id>; błąd huba rzuca Error z .kod jak api(). */
    h.zdjecieSpedycji = async id => {
      if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/.test(id)) throw new Error('hala.zdjecieSpedycji: zły identyfikator');
      const nag = { 'X-Hala-Urzadzenie': urzadzenie() };
      const tokenZapytania = token;
      if (tokenZapytania) nag.Authorization = 'Bearer ' + tokenZapytania;
      let r;
      const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const limit = LIMIT_PLIKU_MS;          // zdjęcie dokumentu (do ~1 MB) na słabym łączu hali — limit jak wysyłka pliku
      const zegar = stop ? setTimeout(() => stop.abort(), limit) : null;
      try {
        try { r = await fetch(hub + '/api/v1/lider/spedycja/zdjecie/' + id, { method: 'GET', headers: nag, cache: 'no-store', signal: stop ? stop.signal : undefined }); }
        catch (e) { bladSieci(); throw (stop && stop.signal.aborted ? bladLimitu(limit) : e); }
        if (!r.ok) {
          let dane = null;
          try { dane = await r.json(); } catch (e) { dane = null; }
          if (toNieHub(r.status, dane)) bladSieci();
          if (r.status === 401 && tokenZapytania && token === tokenZapytania) await utracSesje(dane);
          const e = new Error(tekstHuba((dane && dane.blad) || `HTTP ${r.status}`)); e.kod = r.status; e.odHuba = !!(dane && typeof dane === 'object');
          e.powod = (dane && typeof dane.kod === 'string') ? dane.kod : null;
          throw e;
        }
        return await r.blob();
      } finally { clearTimeout(zegar); }
    };
    h.pobierz = async (sciezka, nazwaPliku, opcje) => {
      if (typeof sciezka !== 'string' || !sciezka.startsWith('/api/v1/eksport/') || /\/\.\.?(\/|$|\?)|\/\//.test(sciezka))
        throw new Error('hala.pobierz: tylko zestawienia /api/v1/eksport/…');
      const nag = { 'X-Hala-Urzadzenie': urzadzenie() };
      const tokenZapytania = token;
      if (tokenZapytania) nag.Authorization = 'Bearer ' + tokenZapytania;
      let r;
      const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const limit = limitZapytania('GET', sciezka);       // 10 min (LIMIT_EKSPORTU_MS) — tylko do nagłówków odpowiedzi
      const zegar = stop ? setTimeout(() => stop.abort(), limit) : null;
      try { r = await fetch(hub + sciezka, { method: 'GET', headers: nag, cache: 'no-store', signal: stop ? stop.signal : undefined }); }
      catch (e) { clearTimeout(zegar); bladSieci(); throw (stop && stop.signal.aborted ? bladLimitu(limit) : e); }
      clearTimeout(zegar);
      if (!r.ok) {
        let dane = null;
        try { dane = await r.json(); } catch (e) { dane = null; }
        if (toNieHub(r.status, dane)) bladSieci();
        if (r.status === 401 && tokenZapytania && token === tokenZapytania) await utracSesje(dane);
        // odHuba jak w api(): „HTTP 530” od Cloudflare (zgaszony tunel) to brak połączenia, a nie odmowa huba —
        // pasek „Do Excela” mówi wtedy po polsku, że potrzebne jest połączenie, zamiast pokazać kod.
        const e = new Error(tekstHuba((dane && dane.blad) || `HTTP ${r.status}`)); e.kod = r.status; e.odHuba = !!(dane && typeof dane === 'object');
        throw e;
      }
      const plik = await r.blob();
      const z = /filename="([^"]+)"/.exec(r.headers && r.headers.get ? r.headers.get('Content-Disposition') || '' : '');
      const nazwa = nazwaPliku || (z && z[1]) || 'gk-zestawienie.csv';
      if (opcje && opcje.tylkoDane) return { nazwa, tekst: await plik.text(), rozmiar: plik.size };
      if (typeof document !== 'undefined' && document.createElement && typeof URL !== 'undefined' && URL.createObjectURL) {
        const adres = URL.createObjectURL(plik);
        const a = document.createElement('a');
        a.href = adres; a.download = nazwa; a.rel = 'noopener'; a.style.display = 'none';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(adres), 10000);   // przeglądarka musi zdążyć zacząć zapis
      }
      return { nazwa, rozmiar: plik.size };
    };
    h.etykieta = (typ, status) => ((h.kontrakt && h.kontrakt.obiekty[typ]) || { statusy: {} }).statusy[status] || status;

    function przyjmijStan(stan) {
      if (!stan) return false;
      if (stan.typ === 'slownik') {
        const d = stan.dane || {};
        if (!h.slowniki[d.slownik]) h.slowniki[d.slownik] = {};
        if (stan.aktywny) h.slowniki[d.slownik][d.klucz] = d.wartosc; else delete h.slowniki[d.slownik][d.klucz];
        pamiec.zapisz('slowniki', h.slowniki).catch(console.error);
        emituj('slowniki', { slownik: d.slownik, klucz: d.klucz });
        return false;
      }
      if (o.typy.length && !o.typy.includes(stan.typ)) return false;
      const byl = stanSerwera.get(stan.typ + '|' + stan.id);
      if (byl && byl.seq !== null && stan.seq !== null && stan.seq < byl.seq) return false;   // starsza migawka
      stanSerwera.set(stan.typ + '|' + stan.id, stan);
      return true;
    }

    /* Zamknięte obiekty starsze niż okno o.dni wypadają z pamięci — tak jak przy pełnym wczytaniu.
       Pełne wczytanie jest tylko przy logowaniu, a monitor w biurze ma sesję na 90 dni: bez tego
       stan rósłby bez końca i przy każdym zdarzeniu zapisywał się cały do IndexedDB. */
    let ostatnieCiecie = 0;
    function przytnijStan() {
      if (Date.now() - ostatnieCiecie < 600000) return;
      ostatnieCiecie = Date.now();
      const granica = iso(Date.now() - o.dni * 86400000);
      for (const [k, s] of stanSerwera) if (!s.aktywny && s.zmieniono && s.zmieniono < granica) stanSerwera.delete(k);
    }

    function przyjmijZdarzenia(lista) {
      const zmienione = [];
      for (const w of lista) {
        // Strumień i dociąganie działają równolegle — to samo zdarzenie potrafi przyjść dwa razy,
        // a spóźniona odpowiedź dociągania niesie starszy stan. Kursor seq rozstrzyga.
        if (w.zdarzenie.seq <= seq) continue;
        seq = w.zdarzenie.seq;
        if (przyjmijStan(w.stan)) zmienione.push(w.stan);
        emituj('zdarzenie', w.zdarzenie);
      }
      if (lista.length) {
        przytnijStan();
        przeliczWidok();
        zapiszStanPozniej();
        for (const s of zmienione) emituj('zmiana', { typ: s.typ, id: s.id, obiekt: h.obiekt(s.typ, s.id) });
      }
    }

    // --- pełne wczytanie stanu (start albo zbyt duża luka)
    async function wczytajWszystko() {
      const od = iso(Date.now() - o.dni * 86400000);
      // NAJMNIEJSZY seq z odpowiedzi: zdarzenia, które wpadły między pobraniem typu A i B,
      // zostaną dociągnięte jeszcze raz — ponowne przyjęcie stanu niczego nie psuje, pominięcie tak.
      const sl = await wczytajSlowniki();
      let nowySeq = sl.seq;
      const nowe = new Map();
      for (const typ of o.typy) {
        const r = await api('GET', `/api/v1/stan/${encodeURIComponent(typ)}?aktywne=1&od=${encodeURIComponent(od)}&limit=5000`);
        for (const s of r.obiekty) nowe.set(s.typ + '|' + s.id, s);
        // Etap 1: serwer dopisuje ucieto/razem/pokazano, gdy pasuje więcej obiektów, niż zmieścił limit — aplikacja (Panel) mówi o tym.
        if (r.ucieto) emituj('ucieto', { typ, pokazano: r.pokazano, razem: r.razem });
        nowySeq = Math.min(nowySeq, r.seq);
      }
      stanSerwera.clear();
      for (const [k, v] of nowe) stanSerwera.set(k, v);
      seq = nowySeq;
      // Epokę zapamiętujemy dopiero PO wczytaniu — przerwane wczytanie (sieć mrugnęła) powtórzy się przy następnym razie.
      const przywrocona = epoka !== null && innaEpoka(sl.epoka);
      if (typeof sl.epoka === 'string' && sl.epoka) { epoka = sl.epoka; await pamiec.zapisz('epoka', epoka); }
      przeliczWidok();
      zapiszStanPozniej();
      emituj('zmiana', { typ: '*' });
      if (przywrocona) {
        emituj('epoka', { epoka });
        odnowPush();                          // hub po przywróceniu ma nowy klucz powiadomień (kopia jest bez sekretów)
      }
    }

    async function wczytajSlowniki() {
      const r = await api('GET', '/api/v1/slowniki');
      h.slowniki = r.slowniki; h.pracownicy = r.pracownicy;
      await pamiec.zapisz('slowniki', h.slowniki);
      await pamiec.zapisz('pracownicy', h.pracownicy);
      emituj('slowniki', {});
      return { seq: r.seq, epoka: r.epoka };
    }

    async function wczytajKontrakt() {
      h.kontrakt = await api('GET', '/api/v1/kontrakt');
      await pamiec.zapisz('kontrakt', h.kontrakt);
    }

    // --- kolejka
    /* Zapis do pamięci telefonu, który NIE może zawieść po cichu (etap 3). Przeglądarka potrafi zamknąć połączenie z IndexedDB
       (uśpiona karta, brak miejsca, czyszczenie pamięci): wtedy raz otwieramy bazę od nowa i powtarzamy; jeśli dalej nie
       wychodzi — błąd z napisem „NIE ZAPISANO” (e.nieZapisano), który aplikacja pokazuje, zamiast kręcić kołem bez końca. */
    async function zapisBezpiecznie(praca) {
      try { return await praca(); } catch (e) {
        if (bazaZamknieta(e)) {
          try { db = await otworzBaze('hala-' + nazwaPamieci); return await praca(); } catch (e2) { e = e2; }
        }
        throw bladZapisu(e);
      }
    }

    /* Zdjęcia osoby w telefonie: czekają na wysłanie (pliki) i odrzucone przez serwer (plikiOdrzucone, z powodem). Liczymy
       tylko zdjęcia zalogowanej osoby (jak zapisy — telefon bywa wspólny), bez zdjęć sprzed pola `autor`. */
    let plikiLiczniki = { czeka: 0, odrzucone: 0 }, plikiBrudne = true, plikiDla = null;     // brudne: pliki się zmieniły od ostatniego liczenia
    async function policzPliki() {
      const ja = h.pracownik && h.pracownik.id;
      if (!plikiBrudne && plikiDla === ja) return;    // sama kolejka zdarzeń nie zmienia zdjęć — bez drugiej transakcji na każdy zapis
      plikiBrudne = false; plikiDla = ja;
      try {
        const wszystkie = await dzialanie(db, 'pliki', 'readonly', s => s.getAll());
        const moje = wszystkie.filter(p => !p.autor || !ja || p.autor === ja);
        plikiLiczniki = { czeka: moje.filter(p => !p.wyslany && !p.odrzucony).length, odrzucone: moje.filter(p => !p.wyslany && p.odrzucony).length };
      } catch (e) { plikiBrudne = true; /* baza chwilowo niedostępna — zostaje poprzednia liczba, policzymy przy następnym razie */ }
    }

    async function odswiezKolejke() {
      kolejkaCache = await dzialanie(db, 'kolejka', 'readonly', s => s.getAll());
      przeliczWidok();
      const odrz = (await mojeOdrzucone()).length;
      await policzPliki();
      // moje = zapisy zalogowanej osoby — tylko te wysyłamy; cudze czekają na jej powrót (telefon bywa wspólny).
      emituj('kolejka', { oczekuje: kolejkaCache.length, moje: mojeWKolejce(), odrzucone: odrz, pliki: plikiLiczniki.czeka, plikiOdrzucone: plikiLiczniki.odrzucone });
    }

    h.nowyId = uuid;

    /* 1.54.0: Prezes w Produkcji, UR i KJ tylko ogląda (podgladPrezesa) — klasa na <body> chowa przyciski zmian (hala.css, arkusze modułów),
       a h.zapisz i h.dodajPlik odmawiają, zanim cokolwiek trafi do kolejki (hub i tak by odrzucił). */
    h.tylkoPodglad = () => !!(h.pracownik && podgladPrezesa(h.pracownik.role, o.aplikacja, h.kontrakt));
    function oznaczPodglad() {
      try { if (global.document && global.document.body) global.document.body.classList.toggle('gk-tylko-podglad', h.tylkoPodglad()); } catch (e) { /* bez DOM (testy w Node) */ }
    }

    /* Zapis zdarzenia. Wraca od razu — sieć jest sprawą kolejki.
       obiekt: uuid nowego obiektu (h.nowyId()) albo klucz istniejącego.     */
    h.zapisz = async (typ, obiekt, dane, opcjeZapisu) => {
      if (!h.pracownik) throw new Error('Nikt nie jest zalogowany');
      if (h.tylkoPodglad()) { const e = new Error(TEKST_PODGLADU_PREZESA); e.kod = KOD_PODGLADU_PREZESA; throw e; }
      if (h.kontrakt && !h.kontrakt.zdarzenia[typ]) throw new Error(`Nieznany typ zdarzenia: ${typ}`);
      // Wymagane zdjęcie / notatka (D31): hub i tak by odrzucił — mówimy od razu, zanim zapis trafi do kolejki.
      if (h.kontrakt) {
        const brak = brakWymagan(h.kontrakt, h.obiekt(h.kontrakt.zdarzenia[typ].obiekt, obiekt), { typ, dane: dane || {} });
        if (brak) throw new Error(brak);
      }
      // Czas zegara telefonu POPRAWIONY o znane przesunięcie względem huba (h.teraz), a nie surowy Date.now(): zapis
      // potrafi poleżeć w kolejce, a zegar w tym czasie przestawić się (ręcznie, po restarcie) — korekta z „wyslano”
      // w chwili wysyłki liczyłaby wtedy przesunięcie z innego zegara niż ten, który podał czas zdarzenia.
      const zd = { id: uuid(), typ, obiekt, czas: iso((opcjeZapisu && opcjeZapisu.czas) || h.teraz()), dane: dane || {} };
      // D78: telefon zna przesunięcie swojego zegara — hub po długiej przerwie przyjmie ten czas zamiast swojego.
      if (zegarZnany) zd.czas_pewny = true;
      await zapisBezpiecznie(() => dzialanie(db, 'kolejka', 'readwrite', s => s.add({ zd, autor: h.pracownik.id, proby: 0, dodano: iso(Date.now()) })));
      await odswiezKolejke();
      const spec = h.kontrakt && h.kontrakt.zdarzenia[typ];
      if (spec) emituj('zmiana', { typ: spec.obiekt, id: obiekt, obiekt: h.obiekt(spec.obiekt, obiekt) });
      if (!h.polaczenie.online || trybOffline) zarejestrujSync();     // D78: bez sieci — wyśle worker, gdy wróci
      h.synchronizuj();
      return zd;
    };

    /* Zdjęcie (albo PDF) do kolejki. Zwraca id do wpisania w pole typu 'pliki'.
       1.52.0 (plik WZ): opcjePliku.dowolny — każdy plik (PDF, arkusz, skan): obraz zmniejszamy jak dotąd, a gdy przeglądarka go nie
       odczyta (np. HEIC), idzie w oryginale; pliki inne niż obraz NIGDY nie przechodzą przez płótno. Limit MAKS_PLIKU_B (jak hub).
       Wpis w IndexedDB dostaje nazwę pliku (pole `nazwa`, nowe i nieobowiązkowe — stare wpisy kolejki wysyłają się jak dotąd). */
    h.dodajPlik = async (plik, opcjePliku) => {
      if (h.tylkoPodglad()) { const e = new Error(TEKST_PODGLADU_PREZESA); e.kod = KOD_PODGLADU_PREZESA; throw e; }
      const op = Object.assign({ maks: 1280, jakosc: 0.75 }, opcjePliku || {});     // D13 (2026-11-25): 1280 px / 0,75 — lżejsze zdjęcie dojdzie przy słabym zasięgu
      let blob = plik;
      const obraz = !!(plik.type && plik.type.startsWith('image/'));
      if (obraz && op.maks) {
        // Ciemne / jednolite zdjęcie nie przechodzi drogą „plik w oryginale” (op.dowolny) — to nie błąd odczytu, tylko zły dowód.
        try { blob = await zmniejszZdjecie(plik, op.maks, op.jakosc); } catch (e) { if (!op.dowolny || (e && e.kod === KOD_ZDJECIE_NIC_NIE_WIDAC)) throw e; blob = plik; }
      }
      if (op.dowolny && blob && blob.size > MAKS_PLIKU_B) throw new Error(TEKST_ZA_DUZY_PLIK);
      const id = uuid();
      const wpis = { id, blob, mime: blob.type || plik.type || 'application/octet-stream', wyslany: false, autor: h.pracownik && h.pracownik.id };
      if (op.dowolny && plik.name) wpis.nazwa = String(plik.name).slice(0, 120);
      await zapisBezpiecznie(() => dzialanie(db, 'pliki', 'readwrite', s => s.put(wpis)));
      plikiBrudne = true;
      await odswiezKolejke();                       // „2 zdjęcia czekają” widać od razu, nie dopiero po wysyłce
      h.synchronizuj();
      return id;
    };

    /* Zdjęcie usunięte przyciskiem ✕ w formularzu NAPRAWDĘ znika z telefonu (wcześniej znikało tylko z listy w formularzu,
       a plik i tak jechał do huba). Tylko plik, który jeszcze nie wyszedł i którego nie wskazuje żaden zapis w kolejce
       (wtedy zapis trafiłby do huba z odwołaniem do nieistniejącego zdjęcia). → true, gdy usunięto. */
    h.usunPlik = async id => {
      if (!id || kolejkaCache.some(w => JSON.stringify(w.zd.dane || {}).includes(id))) return false;
      const p = await dzialanie(db, 'pliki', 'readonly', s => s.get(id));
      if (!p || p.wyslany) return false;
      await dzialanie(db, 'pliki', 'readwrite', s => s.delete(id));
      plikiBrudne = true;
      const u = adresyLokalne.get(id);
      if (u) { adresyLokalne.delete(id); try { URL.revokeObjectURL(u); } catch (e) { /* stara przeglądarka */ } }
      await odswiezKolejke();
      return true;
    };
    /* Zdjęcia, których serwer nie przyjął (zły typ, za duże) — z powodem; „Spróbuj ponownie” (h.ponowPlik) zdejmuje znacznik
       odrzucenia i wysyła od nowa; „Usuń” — h.usunOdrzuconyPlik. */
    h.odrzuconePliki = async () => {
      const ja = h.pracownik && h.pracownik.id;
      return (await dzialanie(db, 'pliki', 'readonly', s => s.getAll()))
        .filter(p => !p.wyslany && p.odrzucony && (!p.autor || !ja || p.autor === ja))
        .map(p => ({ id: p.id, powod: p.odrzucony, mime: p.mime || '', rozmiar: (p.blob && p.blob.size) || 0 }));
    };
    h.ponowPlik = async id => {
      const p = await dzialanie(db, 'pliki', 'readonly', s => s.get(id));
      if (!p || p.wyslany) return false;
      delete p.odrzucony;
      await dzialanie(db, 'pliki', 'readwrite', s => s.put(p));
      plikiBrudne = true;
      await odswiezKolejke();
      h.synchronizuj();
      return true;
    };
    h.usunOdrzuconyPlik = async id => {
      const p = await dzialanie(db, 'pliki', 'readonly', s => s.get(id));
      if (!p || p.wyslany || !p.odrzucony) return false;
      await dzialanie(db, 'pliki', 'readwrite', s => s.delete(id));
      plikiBrudne = true;
      await odswiezKolejke();
      return true;
    };

    /* Adresy blob: podglądów zdjęć z telefonu. Najwyżej MAKS_ADRESOW naraz — najstarszy zwalniamy: telefon lidera i monitor
       mają stronę otwartą całą zmianę (albo tygodniami), a każdy adres trzyma zdjęcie w pamięci do zamknięcia strony.
       Zwolniony adres przy następnym rysowaniu ekran dostaje od nowa. */
    const adresyLokalne = new Map(), MAKS_ADRESOW = 40;
    h.adresPliku = async id => {
      if (adresyLokalne.has(id)) return adresyLokalne.get(id);
      // Odczyt podglądu nie może wywrócić ekranu: telefon wracający z tła (system zamknął połączenie z IndexedDB) rzucał tu wyjątek,
      // przez co pole zdjęć (Lider.poleZdjec) nigdy się nie przerysowywało i nie dało się dodać kolejnego zdjęcia. Ponawiamy raz (zapisBezpiecznie
      // otwiera bazę od nowa), a po drugim błędzie podgląd bierze się z huba.
      let w = null;
      try { w = await zapisBezpiecznie(() => dzialanie(db, 'pliki', 'readonly', s => s.get(id))); } catch (e) { w = null; }
      if (w && w.blob) {
        const u = URL.createObjectURL(w.blob);
        adresyLokalne.set(id, u);
        while (adresyLokalne.size > MAKS_ADRESOW) {
          const [najstarszy, stary] = adresyLokalne.entries().next().value;
          adresyLokalne.delete(najstarszy);
          try { URL.revokeObjectURL(stary); } catch (e) { /* stara przeglądarka */ }
        }
        return u;
      }
      return `${hub}/api/v1/pliki/${encodeURIComponent(id)}`;
    };

    /* Odrzucone przez hub — tylko zapisy zalogowanej osoby (test właściciela 2026-10-13: na wspólnym telefonie KJ
       następna osoba widziała cudzy odrzucony zapis „Nie wysłane: 1”). Wpis bez autora (sprzed tej zmiany) widzi każdy. */
    async function mojeOdrzucone() {
      const ja = h.pracownik && h.pracownik.id;
      return (await dzialanie(db, 'odrzucone', 'readonly', s => s.getAll())).filter(x => !x.autor || !ja || x.autor === ja);
    }
    h.odrzucone = () => mojeOdrzucone();
    /* Właściciel 2026-12-14: zdarzenie 'odrzucone' / 'konflikt' dotyczy zapisu zalogowanej osoby, wysłanego z tego urządzenia przez nią
       samą (nie przekazanego przez kierownika — D78)? Tylko wtedy aplikacja pokazuje dymek Hala.ZAPIS_NIE_WSZEDL; nikt inny nic nie widzi. */
    h.mojZapis = e => !!(e && !e.przekaz && h.pracownik && (!e.autor || e.autor === h.pracownik.id));
    h.usunOdrzucone = async id => { await dzialanie(db, 'odrzucone', 'readwrite', s => s.delete(id)); await odswiezKolejke(); };
    /* „Spróbuj ponownie” przy odrzuconym zapisie (etap 3): zapis wraca do kolejki z tym samym uuid i czasem zdarzenia, a wpis z
       listy „Nie wysłane” znika. Hub rozstrzygnie jeszcze raz (np. po zmianie roli, po dojściu zdjęcia albo gdy konflikt ustąpił);
       jeśli nadal odmówi, trafi na listę z nowym powodem. Tylko zapis tej osoby — cudzych nie przerzucamy na jej konto. */
    h.ponowOdrzucone = async id => {
      const w = (await mojeOdrzucone()).find(x => x.id === id);
      if (!w || !w.zd || !h.pracownik || (w.autor && w.autor !== h.pracownik.id)) return false;
      await new Promise((ok, zle) => {
        const t = db.transaction(['kolejka', 'odrzucone'], 'readwrite');
        t.objectStore('kolejka').add({ zd: w.zd, autor: w.autor || h.pracownik.id, proby: 0, dodano: iso(Date.now()) });
        t.objectStore('odrzucone').delete(id);
        t.oncomplete = ok; t.onerror = () => zle(t.error); t.onabort = () => zle(t.error || new Error('przerwane'));
      }).catch(e => { throw bladZapisu(e); });
      await odswiezKolejke();
      h.synchronizuj();
      return true;
    };
    /* Etap 6c („Cofnij”): zapis, który jeszcze NIE wyszedł z telefonu, można wycofać z kolejki, jakby go nie było — bez wysyłania
       i bez zmiany formatu kolejki (kasujemy tylko wpis). Zapis, który właśnie jedzie w paczce, wycofać się nie da (hub może go już
       mieć) — wtedy aplikacja wysyła zdarzenie cofające (zlecenie.cofniete). Cache czyścimy od razu, przed kasowaniem w bazie:
       inaczej synchronizacja mogłaby wziąć wpis ze starego cache. Zdjęcia dołączone do wycofanego zapisu usuwamy z telefonu.
       → true, gdy wycofano. Tylko zapis zalogowanej osoby. */
    h.wycofajZKolejki = async id => {
      const w = kolejkaCache.find(x => x.zd && x.zd.id === id);
      if (!w || wDrodze.has(id) || !h.pracownik || (w.autor && w.autor !== h.pracownik.id)) return false;
      kolejkaCache = kolejkaCache.filter(x => x.nr !== w.nr);
      await dzialanie(db, 'kolejka', 'readwrite', s => s.delete(w.nr));
      await odswiezKolejke();
      const spec = h.kontrakt && h.kontrakt.zdarzenia[w.zd.typ];
      if (spec) emituj('zmiana', { typ: spec.obiekt, id: w.zd.obiekt, obiekt: h.obiekt(spec.obiekt, w.zd.obiekt) });
      const dw = w.zd.dane || {};
      const ids = [].concat(dw.zdjecia || [], dw.wz_zdjecia || [], [].concat(dw.zalaczniki || []).map(x => x && x.id).filter(Boolean));     // 1.52.0/1.53.0: pliki WZ też
      for (const plik of ids) { try { await h.usunPlik(plik); } catch (e) { /* zostaje — pójdzie jako zwykły plik */ } }
      return true;
    };
    const mojeWKolejce = () => (h.pracownik ? kolejkaCache.filter(w => w.autor === h.pracownik.id).length : 0);
    h.stanKolejki = () => ({ oczekuje: kolejkaCache.length, moje: mojeWKolejce(), pozycje: kolejkaCache.map(w => w.zd),
                             pliki: plikiLiczniki.czeka, plikiOdrzucone: plikiLiczniki.odrzucone });

    // --- synchronizacja: najpierw zdarzenia (D13), potem pliki, potem to, co nowego w hubie
    /* Pliki (zdjęcia) osoby `autor` — tym tokenem, który jest teraz. Zwraca błąd plików (czekają) albo null.
       tylkoAutora: przy przekazaniu (D78) tylko pliki tej osoby (bez starych plików bez autora). */
    async function wyslijPliki(autor, innaOsoba, tylkoAutora) {
      const innaOsobaWysyla = !!tylkoAutora;          // tylkoAutora = przekazanie (D78): wysyła ktoś inny niż autor
      const pliki = await dzialanie(db, 'pliki', 'readonly', s => s.getAll());
      let bladPlikow = null, ruszono = false;
      // Numery wpisów tej osoby, które już były w kolejce na starcie pętli: przerywamy dopiero na NOWYM wpisie (nie na zatkanym starym).
      const bylo = new Set(kolejkaCache.filter(w => w.autor === autor).map(w => w.nr));
      for (const p of pliki.filter(p => !p.wyslany && !p.odrzucony && (tylkoAutora ? p.autor === autor : (!p.autor || p.autor === autor)))) {
        if (innaOsoba()) break;
        // D13: w trakcie wysyłki zdjęć doszedł nowy zapis tej osoby (np. zgłoszenie awarii) — przerywamy pętlę zdjęć; zapis idzie
        // następnym przebiegiem (zapisz() zawsze prosi o ponowienie), a reszta zdjęć dojdzie zaraz po nim.
        if (ruszono && kolejkaCache.some(w => w.autor === autor && !bylo.has(w.nr))) break;
        ruszono = true;
        try {
          await api('PUT', `/api/v1/pliki/${encodeURIComponent(p.id)}`, p.blob, { naglowki: { 'Content-Type': p.mime || 'image/jpeg' } });
          p.wyslany = true; p.wyslanyKiedy = Date.now();
        } catch (e) {
          if (e.kod === 401) throw e;                  // sesja skończona — nic dalej nie pójdzie
          // Kłopot huba albo drogi, a nie pliku: 5xx (507 = pełny dysk, dobowy limit), brak odpowiedzi, 4xx bez JSON-a
          // (strona błędu Cloudflare, bramy) — plik czeka w telefonie i pójdzie później. Przerywamy tylko PLIKI:
          // zdarzenia (np. zgłoszenie awarii) idą dalej — zdjęcie dojdzie, gdy hub znowu je przyjmie (etap 1).
          if (!e.kod || e.kod >= 500 || !e.odHuba) { bladPlikow = e; break; }
          // Hub świadomie nie przyjął pliku (typ, rozmiar): plik zostaje w telefonie z powodem.
          p.odrzucony = e.message;
          emituj('odrzucone', { plik: p.id, powod: e.message, autor: p.autor || autor, przekaz: !!innaOsobaWysyla });
        }
        // Zapis wyniku tylko dla pliku, który nadal jest w telefonie: ✕ (h.usunPlik) w trakcie wysyłki nie może go wskrzesić.
        if (await dzialanie(db, 'pliki', 'readonly', s => s.get(p.id))) await dzialanie(db, 'pliki', 'readwrite', s => s.put(p));
      }
      if (ruszono) { plikiBrudne = true; await odswiezKolejke(); }        // „N zdjęć czeka” maleje w miarę wysyłki
      return bladPlikow;
    }

    /* Zapisy osoby `autor` z kolejki. przekaz (D78): wysyła je ktoś inny (kierownik, administrator) — w paczce pole
       `autor`, hub sprawdza uprawnienie i zapisuje „przekazał”. Zwraca { wyslane, odrzucone }. */
    async function wyslijZdarzenia(autor, innaOsoba, przekaz) {
      let lista = kolejkaCache.filter(w => w.autor === autor);
      let rozmiar = PACZKA, wyslane = 0, odrzucone = 0, inneKonto = false;
      while (lista.length && !innaOsoba()) {
        const paczka = lista.slice(0, rozmiar);
        let r;
        // Etap 6c: te zapisy jadą — „Cofnij” nie wycofa ich już z kolejki (h.wycofajZKolejki). Ustawiamy synchronicznie, przed await.
        for (const w of paczka) wDrodze.add(w.zd.id);
        try {
          // „wyslano” w tej samej skali co czas zdarzeń (h.teraz) — hub dorzuca tylko różnicę, której telefon jeszcze nie znał.
          r = await api('POST', '/api/v1/zdarzenia', Object.assign({ wyslano: iso(h.teraz()), zdarzenia: paczka.map(w => w.zd) },
                                                                   przekaz ? { autor } : {}));
        } catch (e) {
          if (e.kod === 413 && rozmiar > 1) { rozmiar = Math.ceil(rozmiar / 2); for (const w of paczka) wDrodze.delete(w.zd.id); continue; }   // za duża paczka — dzielimy
          // Inny błąd (sieć, 5xx): paczka mogła dojść mimo to — zapisy zostają „w drodze”, więc nie da się ich już wycofać z kolejki
          // (Cofnij wyśle wtedy zdarzenie cofające, po oryginale; hub odfiltruje duplikat oryginału).
          throw e;
        }
        const wyniki = new Map(r.wyniki.map(w => [w.id, w]));
        await new Promise((ok, zle) => {
          const t = db.transaction(['kolejka', 'odrzucone'], 'readwrite');
          for (const w of paczka) {
            const wynik = wyniki.get(w.zd.id);
            if (!wynik) continue;
            if (wynik.status === 'odrzucone') t.objectStore('odrzucone').put({ id: w.zd.id, zd: w.zd, autor: w.autor, powod: wynik.powod, kiedy: iso(Date.now()) });
            t.objectStore('kolejka').delete(w.nr);
            // Konflikt (stan się nie zmienił) aplikacje pokazują jako „ktoś zmienił to wcześniej”; sam poprawiony czas
            // telefonu (etap 1) to nie konflikt — osobny sygnał 'uwaga', żeby nie straszyć człowieka nieprawdą.
            if (wynik.uwaga) emituj(jestKonflikt(wynik.uwaga) ? 'konflikt' : 'uwaga', { zdarzenie: w.zd, uwaga: wynik.uwaga, autor: w.autor, przekaz: !!przekaz });
          }
          t.oncomplete = ok; t.onerror = () => zle(t.error);
          t.onabort = () => zle(t.error || new Error('Zapis na tym urządzeniu przerwany (brak miejsca?)'));
        });
        for (const w of paczka) wDrodze.delete(w.zd.id);       // odpowiedź jest, wpisy poszły z kolejki
        for (const w of paczka) {
          const x = wyniki.get(w.zd.id);
          if (!x) continue;
          if (x.status === 'odrzucone') { odrzucone++; emituj('odrzucone', { zdarzenie: w.zd, powod: x.powod, autor: w.autor, przekaz: !!przekaz }); } else wyslane++;
          if (x.status === 'odrzucone' && x.kod === KOD_INNEJ_ZMIANY && !przekaz) inneKonto = true;
        }
        await odswiezKolejke();
        lista = kolejkaCache.filter(w => w.autor === autor);
        if (paczka.every(w => !wyniki.has(w.zd.id))) break;       // hub nic nie rozpoznał — nie kręcimy się w kółko
      }
      /* 1.50.0: cudze konto na innej zmianie — najpierw cała kolejka tej osoby (odrzucone idą na półkę „Odrzucone”, nic nie
         wraca do kolejki, więc bez pętli i bez kolejnych wylogowań przy następnym logowaniu), potem JEDEN komunikat i wylogowanie
         (h.wyloguj — jak przycisk Wyloguj: kolejki i danych offline innych osób nie rusza). */
      if (inneKonto && !innaOsoba()) {
        emituj('inne_konto', { komunikat: TEKST_INNEJ_ZMIANY, kod: KOD_INNEJ_ZMIANY, pracownik: h.pracownik });
        await h.wyloguj({ powod: 'inne_konto' });
      }
      return { wyslane, odrzucone, inneKonto };
    }

    h.synchronizuj = async zaswiezoMs => {      // zaswiezoMs (liczba, tylko z logowania): pomiń dociąganie tuż po dociągnięciu przez strumień
      // D78: tryb bez sieci nie ma tokenu — tylko sprawdzamy, czy hub wrócił (i logujemy tę osobę jej hasłem z pamięci strony).
      if (trybOffline) { await sprobujWrocic(); return; }
      if (!token || !db) return;
      // Trwa wysyłka: ten zapis mógł przyjść już po wyliczeniu paczki (np. w czasie dociągania) — bez ponowienia czekałby
      // na następny cykl co 20 s, a to bywa zgłoszenie awarii. Jedno ponowienie zaraz po bieżącej wysyłce.
      if (synchronizuje) { synchronizujPonownie = true; return; }
      synchronizuje = true;
      // Osoba i jej token z jednej chwili: gdy w trakcie zaloguje się ktoś inny, nie wysyłamy jego zapisów ani plików
      // tokenem poprzedniej osoby (ani odwrotnie) — przerywamy, a ponowienie wyśle je już właściwym tokenem.
      const mojToken = token, ja = h.pracownik.id;
      const innaOsoba = () => token !== mojToken;
      try {
        // D13 (2026-11-25): zdarzenie (np. zgłoszenie awarii) idzie PRZED zdjęciami — przy słabym zasięgu zdjęcia potrafią zająć całą
        // synchronizację; hub przyjmuje zdarzenie z id pliku, który dojdzie chwilę później (sprawdza tylko kształt id), a kolejka
        // plików i zdarzeń ma ten sam format co dotąd.
        // Błąd zdarzeń (np. 5xx huba) nie blokuje zdjęć — jak dotąd każda część idzie osobno; błąd zdarzeń rzucamy dalej po zdjęciach.
        let bladZdarzen = null;
        try { await wyslijZdarzenia(ja, innaOsoba, false); } catch (e) { if (e.kod === 401) throw e; bladZdarzen = e; }
        const bladPlikow = await wyslijPliki(ja, innaOsoba, false);
        if (bladZdarzen) throw bladZdarzen;
        await dociagnij(typeof zaswiezoMs === 'number' ? zaswiezoMs : 0);
        h.polaczenie.ostatniaSynchronizacja = iso(Date.now());
        h.polaczenie.blad = null;
        /* 21.12 (iPhone w powłoce: „Brak serwera od 14:45” w KJ ponad minutę, a hub działał): serwer właśnie odpowiedział, a strumień
           czeka w przerwie przed ponowną próbą (do 30 s, po powrocie z tła dłużej) — budzimy go od razu, wstęga znika po jego otwarciu. */
        if (!h.polaczenie.strumien && obudzStrumien) obudzStrumien();
        // Zdarzenia doszły, zdjęcia czekają — osobne pole, bo `blad` aplikacje czytają jako „brak połączenia z hubem”.
        // Kolejna synchronizacja (co 20 s) ponowi pliki.
        h.polaczenie.bladPlikow = bladPlikow ? bladPlikow.message : null;
        if (!innaOsoba()) zglosKolejke(false).catch(() => {});
      } catch (e) {
        h.polaczenie.blad = e.message;
        zarejestrujSync();                       // D78: wyśle worker, gdy wróci sieć (Android/Chromium)
      } finally {
        synchronizuje = false;
        if (innaOsoba()) synchronizujPonownie = true;
        emituj('polaczenie', Object.assign({}, h.polaczenie));
        if (synchronizujPonownie) { synchronizujPonownie = false; setTimeout(() => h.synchronizuj(), 0); }
      }
    };

    /* D78: zapisy innych osób na tym urządzeniu (wspólny telefon): [{ autor, nazwa, ile, najstarszy, mozna }] — mozna:
       zalogowana osoba może je wysłać w imieniu autora (Hala.mozePrzekazac; decyduje hub). */
    h.cudzeZapisy = () => {
      const ja = h.pracownik && h.pracownik.id;
      const grupy = new Map();
      for (const w of kolejkaCache) {
        if (!w.autor || w.autor === ja) continue;
        const g = grupy.get(w.autor) || { autor: w.autor, ile: 0, najstarszy: null };
        g.ile++;
        const c = w.zd && w.zd.czas;
        if (c && (!g.najstarszy || c < g.najstarszy)) g.najstarszy = c;
        grupy.set(w.autor, g);
      }
      const zespoly = Object.assign({}, ((h.kontrakt && h.kontrakt.stale) || {}).zespoly || {}, ((h.kontrakt && h.kontrakt.stale) || {}).zespoly_przekazania || {});
      return Array.from(grupy.values()).map(g => {
        const p = (h.pracownicy || []).find(x => x && x.id === g.autor);
        return Object.assign(g, { nazwa: (p && p.nazwa) || g.autor,
                                  mozna: !!token && !!h.pracownik && !!p && mozePrzekazac(h.pracownik.role, p.role, zespoly) });
      }).sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa)));
    };
    /* D78: wyślij zapisy osoby `autor` (wspólny telefon, ta osoba się nie loguje) tokenem zalogowanego kierownika albo
       administratora — hub przyjmuje je jako zapisy autora z „przekazał: <ja>”. Tylko z siecią i zwykłą sesją. Błąd huba
       (403 — brak uprawnienia) rzuca dalej, tekst po polsku. → { wyslane, odrzucone } */
    h.wyslijCudze = async autor => {
      if (!token || !h.pracownik) { const e = new Error('Zaloguj się przy sieci, żeby wysłać zapisy innej osoby.'); e.kod = 401; throw e; }
      if (!autor || autor === h.pracownik.id) { await h.synchronizuj(); return { wyslane: 0, odrzucone: 0 }; }
      for (let i = 0; synchronizuje && i < 300; i++) await new Promise(ok => setTimeout(ok, 100));
      // Wysyłka dalej trwa (słaby zasięg, dużo zdjęć): nie ruszamy drugiej obok — dwie naraz wysyłały te same zapisy i zerowały
      // sobie nawzajem flagę `synchronizuje`.
      if (synchronizuje) { const e = new Error('Trwa wysyłka zapisów — spróbuj za chwilę.'); e.kod = 409; throw e; }
      synchronizuje = true;
      const mojToken = token;
      const innaOsoba = () => token !== mojToken;
      try {
        const wynik = await wyslijZdarzenia(autor, innaOsoba, true);      // D13: zdarzenia przed plikami
        await wyslijPliki(autor, innaOsoba, true);
        zglosKolejke(true).catch(() => {});
        return wynik;
      } finally {
        synchronizuje = false;
        await odswiezKolejke();
        // Jak w h.synchronizuj: zapis tej osoby zrobiony w trakcie „Wyślij” idzie od razu, nie dopiero za 20 s.
        if (synchronizujPonownie) { synchronizujPonownie = false; setTimeout(() => h.synchronizuj(), 0); }
      }
    };

    /* D78: hub dowiaduje się, ile zapisów czeka na tym urządzeniu i czyich (same liczby) — Panel → „Urządzenia
       z niewysłanymi zapisami”. Tylko przy zmianie (albo raz na 15 min), żeby nie pytać huba co 20 s. Pierwsza pusta
       kolejka w tej karcie też idzie raz — kasuje stary wpis tego urządzenia w hubie. */
    let ostatnieZgloszenie = null, zgloszonoKiedy = 0;
    async function zglosKolejke(wymus) {
      if (!token) return;
      const osoby = {};
      let najstarszy = null;
      for (const w of kolejkaCache) {
        if (!w.autor) continue;
        osoby[w.autor] = (osoby[w.autor] || 0) + 1;
        const c = w.zd && w.zd.czas;
        if (c && (!najstarszy || c < najstarszy)) najstarszy = c;
      }
      const podpis = JSON.stringify(osoby);
      if (!wymus && podpis === ostatnieZgloszenie && Date.now() - zgloszonoKiedy < 900000) return;
      ostatnieZgloszenie = podpis; zgloszonoKiedy = Date.now();
      await api('POST', '/api/v1/urzadzenie/kolejka', { osoby, najstarszy });
    }

    /* D78: Background Sync (Android/Chromium) — worker (../wspolne/hala-sync-sw.js) wyśle kolejkę zalogowanej osoby, gdy
       wróci sieć, nawet przy zamkniętej aplikacji. iPhone tego nie ma — tam kolejka idzie przy otwarciu (jak dotąd). */
    function zarejestrujSync() {
      try {
        if (typeof navigator === 'undefined' || !navigator.serviceWorker || !kolejkaCache.length) return;
        navigator.serviceWorker.ready.then(r => (r && r.sync ? r.sync.register('hala-kolejka') : null)).catch(() => {});
      } catch (e) { /* stara przeglądarka — wyśle się przy otwarciu */ }
    }

    /* Jedno dociąganie naraz i bez powtórki zaraz po udanym: po zalogowaniu synchronizacja i strumień pytały o to samo (do 500
       zdarzeń) dwa razy — na słabym LTE podwójny transfer. Drugie wywołanie dostaje wynik trwającego; strumień (`zaswiezo`) pomija
       dociąganie, gdy ta sama sesja dociągnęła przed chwilą — i tak otwiera się z `po=seq`, a hub odtwarza wszystko, co nowsze
       (przy dużej zaległości event „za_duzo”), więc nic nie ginie. */
    let dociaganie = null, dociagnietoOk = { token: null, kiedy: 0 };
    function dociagnij(zaswiezoMs) {
      if (dociaganie) return dociaganie;
      if (zaswiezoMs && dociagnietoOk.token === token && Date.now() - dociagnietoOk.kiedy < zaswiezoMs) return Promise.resolve();
      const mojToken = token;
      dociaganie = dociagnijRaz().then(() => { dociagnietoOk = { token: mojToken, kiedy: Date.now() }; }).finally(() => { dociaganie = null; });
      return dociaganie;
    }
    async function dociagnijRaz() {
      for (let i = 0; i < 50; i++) {
        const r = await api('GET', `/api/v1/zdarzenia?po=${seq}&stan=1&limit=500`);
        // Hub ma MNIEJ zdarzeń, niż telefon już widział: baza odtworzona z kopii albo nowa. Kursor
        // „z przyszłości” zablokowałby dociąganie na zawsze — wczytujemy wszystko od nowa. Inna epoka (etap 2) łapie
        // też przypadek, gdy przywrócona baza zdążyła już dobić do numeru, który telefon widział.
        if (innaEpoka(r.epoka) || r.ostatni_seq < seq || r.ostatni_seq - seq > 5000) { await wczytajWszystko(); return; }
        przyjmijZdarzenia(r.zdarzenia);
        if (!r.wiecej) return;
      }
    }

    // --- strumień na żywo (SSE czytane przez fetch, żeby wysłać nagłówek z tokenem)
    /* Strumień należy do sesji, która go otworzyła. Po „Wyjdź” i zalogowaniu następnej osoby
       na tym samym telefonie stary strumień (stary token) musi się zamknąć: hub przy najbliższym
       budzeniu wysłałby w nim „wylogowany”, a to wylogowałoby NOWĄ osobę. Dlatego: przerwanie
       przy wylogowaniu (AbortController) i sprawdzanie tokenu przy każdym komunikacie.       */
    let przerwijStrumien = null, obudzStrumien = null;
    /* Zmiana osoby (albo brak sieci): zamknij bieżący strumień i przerwij przerwę przed ponownym
       łączeniem — inaczej następna osoba czekała do 30 s na strumień na żywo. */
    function przerwijBiezacyStrumien() {
      if (przerwijStrumien) przerwijStrumien.abort();
      if (obudzStrumien) obudzStrumien();
    }
    async function strumien() {
      if (strumienAktywny) return;
      strumienAktywny = true;
      let przerwa = 2000;
      while (token) {
        const mojToken = token, mojHub = hub;
        const przerwij = typeof AbortController !== 'undefined' ? new AbortController() : null;
        przerwijStrumien = przerwij;
        // Strażnik ciszy: półotwarte połączenie (wifi przeskoczyło między punktami dostępowymi) nie kończy
        // read() nigdy — pasek pokazywałby „połączono”, a na ekran nic by nie przychodziło.
        let straznik = null, zegarWitaj = null, witaj = false, buforowany = false, odNowa = false;
        const pilnuj = () => { clearTimeout(straznik); if (przerwij) straznik = setTimeout(() => przerwij.abort(), o.ciszaStrumieniaMs); };
        try {
          if (!navigator.onLine) { await new Promise(ok => global.addEventListener('online', ok, { once: true })); }
          if (!h.kontrakt) await wczytajKontrakt();      // logowanie przerwane w połowie (sieć mrugnęła)
          await dociagnij(1500);
          if (token !== mojToken) continue;
          if (hub !== mojHub) continue;                   // adres huba zmienił się w trakcie dociągania
          let r;
          // Strażnik otwarcia: bez odpowiedzi w czekajNaglowkiMs przerywamy i próbujemy od nowa (wcześniej fetch mógł wisieć bez limitu).
          if (przerwij) straznik = setTimeout(() => przerwij.abort(), o.czekajNaglowkiMs);
          try {
            r = await fetch(`${hub}/api/v1/strumien?po=${seq}`, {
              headers: { Authorization: 'Bearer ' + mojToken, 'X-Hala-Urzadzenie': urzadzenie() }, cache: 'no-store',
              signal: przerwij ? przerwij.signal : undefined });
          } catch (e) { if (!(przerwij && przerwij.signal.aborted)) bladSieci(); throw e; }
          if (r.status === 401) {
            if (token === mojToken) { let d401 = null; try { d401 = await r.json(); } catch (e) { d401 = null; } await utracSesje(d401); break; }
            continue;
          }
          // Strumienia nie czytamy jako JSON — o „to nie hub” mówią same kody bram Cloudflare i strona 404/405 Pages.
          if ([404, 405, 502, 504, 521, 522, 523, 524, 530].includes(r.status)) bladSieci();
          if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
          h.polaczenie.strumien = true; h.polaczenie.bladOd = null; emituj('polaczenie', Object.assign({}, h.polaczenie));
          przerwa = 2000;
          pilnuj();
          /* Szybki tunel Cloudflare i niektóre pośredniki oddają nagłówki, a treść trzymają (buforują SSE):
             pasek mówiłby „połączono”, a zmiany od innych nie przychodziłyby wcale. Hub wysyła „witaj”
             natychmiast — jego brak oznacza taki strumień (prośba KJ 2026-09-25-kj-tunel-sse). */
          if (przerwij) zegarWitaj = setTimeout(() => { if (!witaj) { buforowany = true; przerwij.abort(); } }, o.czekajWitajMs);
          const czytnik = r.body.getReader();
          const dekoder = new TextDecoder();
          let bufor = '', dalej = true;
          while (dalej) {
            const { value, done } = await czytnik.read();
            pilnuj();
            if (done || token !== mojToken) break;
            bufor += dekoder.decode(value, { stream: true });
            let i;
            while ((i = bufor.indexOf('\n\n')) >= 0) {
              const blok = bufor.slice(0, i); bufor = bufor.slice(i + 2);
              let nazwa = 'message', dane = '';
              for (const linia of blok.split('\n')) {
                if (linia.startsWith('event:')) nazwa = linia.slice(6).trim();
                else if (linia.startsWith('data:')) dane += linia.slice(5).trim();
              }
              if (nazwa === 'zdarzenie') przyjmijZdarzenia([JSON.parse(dane)]);
              else if (nazwa === 'witaj') {
                witaj = true; clearTimeout(zegarWitaj);
                const w = JSON.parse(dane);
                if (w.czas_serwera) ustawZegar(Date.parse(w.czas_serwera) - Date.now());
                // Baza przywrócona między dociągnięciem a otwarciem strumienia: wszystko od nowa, potem strumień od nowa
                // z nowym kursorem (ten był otwarty ze starym seq i pominąłby zdarzenia o „znanych” numerach).
                if (innaEpoka(w.epoka)) { await wczytajWszystko(); odNowa = true; dalej = false; break; }
              }
              else if (nazwa === 'za_duzo') await wczytajWszystko();
              else if (nazwa === 'wylogowany') {
                let dw = null; try { dw = dane ? JSON.parse(dane) : null; } catch (e) { dw = null; }
                if (token === mojToken) await utracSesje(dw);
                dalej = false; break;
              }
            }
          }
          try { czytnik.cancel(); } catch (e) { /* już zamknięty */ }
        } catch (e) {
          if (token === mojToken) h.polaczenie.blad = e.message;     // przerwany przy zmianie osoby — to nie błąd sieci
        } finally {
          // Zawsze zamykamy połączenie — także po błędzie w środku (zły JSON, !r.ok). Przeglądarka daje
          // ~6 połączeń na adres; kilka wiszących strumieni blokowało każde zapytanie do huba.
          clearTimeout(straznik); clearTimeout(zegarWitaj);
          if (przerwij) przerwij.abort();
        }
        h.polaczenie.strumien = false; emituj('polaczenie', Object.assign({}, h.polaczenie));
        if (!token) break;
        if (token !== mojToken) { przerwa = 2000; continue; }      // inna osoba — od razu jej własny strumień
        if (hub !== mojHub) { przerwa = 2000; continue; }          // nowy adres huba (D33) — od razu pod nowym
        if (odNowa) { przerwa = 2000; continue; }                  // nowa epoka bazy — od razu z nowym kursorem
        if (buforowany) {
          // Zamiast łączyć zatrzymany strumień w kółko (pasek migałby co 45 s): dociąganie co kilka sekund,
          // a po ponowStrumienMs jeszcze jedna próba strumienia (sieć mogła się zmienić, np. telefon wrócił na wifi).
          h.polaczenie.dociaganie = true; h.polaczenie.blad = null;
          emituj('polaczenie', Object.assign({}, h.polaczenie));
          const koniec = Date.now() + o.ponowStrumienMs;
          while (token === mojToken && hub === mojHub && Date.now() < koniec) {
            await new Promise(ok => { const t = setTimeout(ok, o.dociaganieMs); obudzStrumien = () => { clearTimeout(t); ok(); }; });
            obudzStrumien = null;
            if (token !== mojToken) break;
            try { await dociagnij(); h.polaczenie.ostatniaSynchronizacja = iso(Date.now()); h.polaczenie.blad = null; }
            catch (e) { h.polaczenie.blad = e.message; }
            emituj('polaczenie', Object.assign({}, h.polaczenie));
          }
          h.polaczenie.dociaganie = false;
          przerwa = 2000;
          continue;
        }
        await new Promise(ok => { const t = setTimeout(ok, przerwa); obudzStrumien = () => { clearTimeout(t); ok(); }; });
        obudzStrumien = null;
        przerwa = Math.min(przerwa * 2, 30000);
      }
      strumienAktywny = false;
    }

    // --- znaczniki urządzenia (D43 §2): hasło raz na 16 godzin na tym urządzeniu (od 2026-11-26 bez PIN-u na co dzień)
    /* Hub po dobrym haśle wydaje znacznik (losowy, 16 h). Trzymamy go per osoba — na wspólnym telefonie lidera loguje
       się kilka osób — w localStorage TEJ aplikacji (klucz hala.<app>.znaczniki; na Pages wszystkie aplikacje dzielą
       źródło, więc przedrostek aplikacji, D33). Mapa: login (imię i nazwisko, karta, id — po loginZNazwy) → {znacznik, do}.
       Wylogowanie go nie kasuje. Od 2026-11-26 znacznik nie otwiera już PIN-u — służy logowaniu bez sieci (D78, weryfikator
       związany ze znacznikiem) i dziennikowi logowań huba. */
    // Klucz zawsze z przedrostkiem 'hala.' (t_dostep.py → WspolneZrodlo sprawdza wszystkie getItem/setItem).
    function czytajZnaczniki() {
      try { const m = JSON.parse((ls && ls.getItem('hala.' + nazwaPamieci + '.znaczniki')) || '{}'); return m && typeof m === 'object' ? m : {}; }
      catch (e) { return {}; }
    }
    function zapiszZnaczniki(m) {
      try { if (ls) ls.setItem('hala.' + nazwaPamieci + '.znaczniki', JSON.stringify(m)); } catch (e) { /* pełna pamięć — następnym razem hasło */ }
    }
    function znacznikDla(ident) {
      const k = loginZNazwy(ident);
      const w = k ? czytajZnaczniki()[k] : null;
      return w && typeof w.znacznik === 'string' && Date.parse(w.do) > h.teraz() ? w : null;
    }
    function zapamietajZnacznik(r, klucze) {
      const m = czytajZnaczniki();
      const teraz = h.teraz();
      for (const k of Object.keys(m)) if (!(Date.parse(m[k] && m[k].do) > teraz)) delete m[k];   // sprzątanie wygasłych
      for (const k of klucze.map(loginZNazwy).filter(Boolean)) m[k] = { znacznik: r.znacznik, do: r.znacznik_do };
      zapiszZnaczniki(m);
    }
    function zapomnijZnacznik(znacznik) {
      if (!znacznik) return;
      const m = czytajZnaczniki();
      for (const k of Object.keys(m)) if (m[k] && m[k].znacznik === znacznik) delete m[k];
      zapiszZnaczniki(m);
    }
    /* Nowy znacznik osoby (logowanie hasłem, zmiana hasła, „Ustaw hasło”): pod podanymi kluczami i pod KAŻDYM innym, który
       trzymał jej poprzedni znacznik (np. karta K1001, gdy tym razem wpisała imię i nazwisko). Hub stary znacznik unieważnia —
       zostawiony pod kartą psułby logowanie bez sieci (weryfikator D78 jest związany ze znacznikiem). */
    function przepiszZnacznik(r, klucze) {
      const m = czytajZnaczniki();
      const kl = klucze.map(loginZNazwy).filter(Boolean);
      const stare = new Set(kl.map(k => m[k] && m[k].znacznik).filter(Boolean));
      for (const k of Object.keys(m)) if (m[k] && stare.has(m[k].znacznik)) kl.push(k);
      zapamietajZnacznik(r, kl);
    }
    /* Pole logowania: od 2026-11-26 zawsze 'haslo' (PIN-ów nie ma). Funkcja zostaje jako część API klienta (dziś wołają ją tylko
       testy — konto.js rysuje pole hasła bez pytania). */
    h.trybLogowania = () => 'haslo';
    h.loginZNazwy = loginZNazwy;

    // --- D78: praca bez połączenia — logowanie hasłem bez sieci
    /* Właściciel 2026-10-19: „Tracąc internet nic nie przerywasz, działasz dalej, a po jego odzyskaniu dane trafiają
       w docelowe miejsca.” Osoba, która na TYM urządzeniu ma ważny znacznik (hasło w ciągu 16 h, D43), loguje się bez
       sieci swoim hasłem (do 2026-11-26 — PIN-em). Bezpieczeństwo:
         * w telefonie tylko weryfikator z huba (liczWeryfikator) — związany ze znacznikiem urządzenia i ważny najdłużej
           do jego końca; nigdy hasło ani skrót hasła z huba; dawny rekord PIN-u (bez wersji „gk-offline-2”) jest pomijany;
         * 5 złych haseł bez sieci — weryfikator i znacznik przepadają, dalej tylko hasło przy sieci;
         * tryb bez sieci NIE ma tokenu: nic nie idzie do huba. Zapisy czekają w kolejce z autorem = ta osoba i wyjdą
           dopiero JEJ sesją (po powrocie sieci klient sam loguje ją hasłem trzymanym tylko w pamięci strony, a gdy strona
           była przeładowana — prosi o zwykłe logowanie). Cudzym tokenem — nigdy (synchronizuj wysyła tylko zapisy osoby
           z tokenu);
         * zegar cofnięty przed chwilę zapisu weryfikatora — odmowa (ktoś przestawia czas, żeby przedłużyć 16 h).
       Rekordy: pamiec 'offline-konta' = { <id osoby>: { pracownik, klucze, sol, iteracje, weryfikator, do, zle, zapisano, wersja } }. */
    const ZLE_PROBY_OFFLINE = 5;
    let trybOffline = null, sekretOffline = null, podpowiedz = '';
    const offlineMozliwy = () => !!subtle() && typeof TextEncoder !== 'undefined';
    async function kontaOffline() { const m = await pamiec.czytaj('offline-konta'); return m && typeof m === 'object' ? m : {}; }
    async function zapamietajOffline(r, klucze) {
      const p = r && r.pracownik;
      if (!p || !p.id) return;
      const m = await kontaOffline();
      for (const [k, w] of Object.entries(m)) if (!w || !(Date.parse(w.do) > h.teraz()) || w.wersja !== WERSJA_OFFLINE) delete m[k];   // wygasłe i dawne PIN-owe
      const o = r.offline;
      if (o && o.wersja === WERSJA_OFFLINE && typeof o.weryfikator === 'string' && typeof o.sol === 'string') {
        const stare = m[p.id] || {};
        m[p.id] = { pracownik: p, klucze: [...new Set([...(stare.klucze || []), ...klucze.map(loginZNazwy).filter(Boolean)])],
                    sol: o.sol, iteracje: o.iteracje || 200000, weryfikator: o.weryfikator, do: o.do || r.znacznik_do,
                    zle: 0, zapisano: Date.now(), wersja: WERSJA_OFFLINE };
      } else delete m[p.id];          // brak weryfikatora (np. hasło do zmiany) — stare hasło bez sieci już nie wpuści
      await pamiec.zapisz('offline-konta', m);
    }
    async function zapomnijOffline(id) {
      const m = await kontaOffline();
      if (id in m) { delete m[id]; await pamiec.zapisz('offline-konta', m); }
    }
    /* Błąd, przy którym próbujemy bez sieci: brak odpowiedzi albo odpowiedź nie od huba (bramka Cloudflare 530/502). */
    const bladSieciLogowania = e => !!e && (!e.kod || !e.odHuba) && e.kod !== 'do_ustawienia';
    function bladLogowania(tekst, kod, powod) { const e = new Error(tekst); e.kod = kod; e.powod = powod; e.bezSieci = true; return e; }

    async function zalogujBezSieci(ident, haslo, z) {
      if (!offlineMozliwy() || !haslo || !z) return null;
      const m = await kontaOffline();
      const klucz = loginZNazwy(ident);
      const id = Object.keys(m).find(k => m[k] && (k === ident || (m[k].klucze || []).includes(klucz)));
      const w = id ? m[id] : null;
      if (!w) return null;
      if (w.wersja !== WERSJA_OFFLINE) { await zapomnijOffline(id); return null; }   // dawny weryfikator PIN-u (sprzed 2026-11-26)
      const teraz = h.teraz();
      if (!(Date.parse(w.do) > teraz) || !(Date.parse(z.do) > teraz) || Date.now() < (w.zapisano || 0) - 300000) {
        await zapomnijOffline(id);
        throw bladLogowania('Bez sieci logowanie działa do 16 godzin od logowania przy sieci na tym urządzeniu — ten czas minął. Zaloguj się przy sieci.', 401, 'wymagane_haslo');
      }
      const ok = rowneTeksty(await liczWeryfikator(haslo, w.sol, w.iteracje, id, z.znacznik), w.weryfikator);
      if (!ok) {
        w.zle = (w.zle || 0) + 1;
        if (w.zle >= ZLE_PROBY_OFFLINE) {
          delete m[id]; await pamiec.zapisz('offline-konta', m);
          zapomnijZnacznik(z.znacznik);         // po 5 złych hasłach bez sieci — dalej tylko przy sieci
          throw bladLogowania('5 złych haseł bez sieci — zaloguj się przy sieci.', 401, 'wymagane_haslo');
        }
        await pamiec.zapisz('offline-konta', m);
        throw bladLogowania('Złe hasło', 401, 'zly_pin');
      }
      if (w.zle) { w.zle = 0; await pamiec.zapisz('offline-konta', m); }
      h.pracownik = w.pracownik;
      token = null;
      trybOffline = { id, ident, do: [w.do, z.do].sort()[0] };
      sekretOffline = haslo;                    // tylko w pamięci strony — do cichego logowania po powrocie sieci
      przerwijBiezacyStrumien();
      await pamiec.usun('token');               // żaden stary token nie może wysłać zapisów tej osoby (ani jej — cudzych)
      await pamiec.zapisz('pracownik', h.pracownik);
      await pamiec.zapisz('sesja-offline', trybOffline);
      h.polaczenie.trybOffline = true;
      await odswiezKolejke();
      emituj('sesja', { zalogowany: true, pracownik: h.pracownik, offline: true });
      emituj('polaczenie', Object.assign({}, h.polaczenie));
      return h.pracownik;
    }
    /* Koniec trybu bez sieci: powrot = 'polaczenie_wrocilo' (hub odpowiada, a hasła w pamięci nie ma — trzeba się
       zalogować, żeby wysłać zapisy), 'koniec_zaufania' (minęło 16 h od hasła), 'wyloguj', 'zalogowany' (zwykła sesja). */
    async function zakonczOffline(powod) {
      if (!trybOffline) return;
      if (powod === 'polaczenie_wrocilo' || powod === 'koniec_zaufania') podpowiedz = trybOffline.ident || '';
      trybOffline = null; sekretOffline = null;
      h.polaczenie.trybOffline = false;
      await pamiec.usun('sesja-offline').catch(() => {});
      if (powod !== 'zalogowany') {
        emituj('sesja', { zalogowany: false, pracownik: h.pracownik, powod });
        emituj('polaczenie', Object.assign({}, h.polaczenie));
      }
    }
    /* Co 20 s (synchronizuj) i po „online”: czy hub już odpowiada. Hasło w pamięci — zwykłe logowanie tej osoby, jej
       kolejka rusza jej tokenem. Bez hasła (strona przeładowana) — koniec trybu i ekran logowania. */
    let wracam = false;
    async function sprobujWrocic() {
      if (!trybOffline || wracam) return;
      if (h.teraz() > Date.parse(trybOffline.do)) { await zakonczOffline('koniec_zaufania'); return; }
      wracam = true;
      try {
        if (sekretOffline) {
          const z = znacznikDla(trybOffline.ident) || znacznikDla(trybOffline.id);
          let r;
          try {
            r = await api('POST', '/api/v1/logowanie', { aplikacja: o.aplikacja, identyfikator: trybOffline.ident, pin: sekretOffline,
                                                         znacznik: z ? z.znacznik : null, offline: offlineMozliwy() }, { bezSesji: true });
          } catch (e) {
            if (e && e.odHuba) await zakonczOffline('polaczenie_wrocilo');   // hub odpowiedział „nie” — człowiek zaloguje się sam
            return;                                                          // dalej bez sieci
          }
          if (r.do_ustawienia && r.do_ustawienia.length) { await zakonczOffline('polaczenie_wrocilo'); return; }
          const ident = trybOffline.ident;
          await zakonczOffline('zalogowany');
          // Od 2026-11-26 każde logowanie hasłem daje NOWY znacznik (dawniej PIN zostawiał stary) — zapisz go, inaczej nowy
          // weryfikator bez sieci byłby związany ze znacznikiem, którego telefon nie zna, i następne wejście bez sieci by nie przeszło.
          if (r.znacznik) przepiszZnacznik(r, [ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
          await zapamietajOffline(r, [ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
          await zakonczLogowanie(r);
          return;
        }
        // Hub odpowiedział (nawet błędem z JSON-em) — jest łączność; brak odpowiedzi / bramka Cloudflare — dalej bez sieci.
        try { await api('GET', '/api/v1/info', undefined, { bezSesji: true }); } catch (e) { if (!(e && e.odHuba)) return; }
        await zakonczOffline('polaczenie_wrocilo');
      } finally { wracam = false; }
    }
    h.trybOffline = () => !!trybOffline;
    h.offlineMozliwy = offlineMozliwy;
    /* Identyfikator osoby, której tryb bez sieci właśnie się skończył — ekran logowania wpisuje go sam (konto.js). */
    h.podpowiedzLoginu = () => { const p = podpowiedz; podpowiedz = ''; return p; };

    // --- sesja
    h.zalogowany = () => !!token || !!trybOffline;
    let ustawienie = null;           // sesja „tylko do ustawienia hasła” (D43 §3a) — tylko w pamięci
    /* dane: { identyfikator, pin } (D24; identyfikator = kod z karty albo login; „pin” to sekret — od 2026-11-26 zawsze
       hasło, nazwa pola bez zmian). D43: dokładamy znacznik urządzenia tej osoby (null, gdy go nie ma — hub wie wtedy, że
       klient zna D43). Błąd 401 „wymagane_haslo” (np. wpisany dawny PIN: „Logowanie PIN-em wyłączone”): zapominamy znacznik.
       Hasło startowe: hub daje sesję tylko do okna „Ustaw hasło” — rzucamy błąd z kod 'do_ustawienia' (HalaKonto.zaloguj
       otwiera okno i woła ustawKonto). */
    h.zaloguj = async dane => {
      const ident = String((dane && dane.identyfikator) || '');
      const z = znacznikDla(ident);
      let r;
      try {
        r = await api('POST', '/api/v1/logowanie', Object.assign({ aplikacja: o.aplikacja, znacznik: z ? z.znacznik : null,
                                                                   offline: offlineMozliwy() }, dane),
                      { bezSesji: true });
      } catch (e) {
        if (e && z && e.powod === 'wymagane_haslo') {
          zapomnijZnacznik(z.znacznik);
        }
        // D78: hub nieosiągalny (brak sieci, tunel padł) — hasłem bez sieci, gdy ta osoba ma na urządzeniu ważny znacznik.
        if (bladSieciLogowania(e)) {
          const p = await zalogujBezSieci(ident, String((dane && dane.pin) || '').trim(), z);
          if (p) return p;
        }
        throw e;
      }
      if (r.znacznik) przepiszZnacznik(r, [ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
      if (!(r.do_ustawienia && r.do_ustawienia.length)) await zapamietajOffline(r, [ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
      if (r.do_ustawienia && r.do_ustawienia.length) {
        ustawienie = { token: r.token, pracownik: r.pracownik, doUstawienia: r.do_ustawienia.slice(), ident };
        const e = new Error('Ustaw nowe hasło.');
        e.kod = 'do_ustawienia'; e.doUstawienia = ustawienie.doUstawienia; e.pracownik = r.pracownik;
        throw e;
      }
      return zakonczLogowanie(r);
    };
    /* Okno „Ustaw hasło” po pierwszym logowaniu (D43 §3a; od 2026-11-26 bez PIN-u): { haslo } → POST /ustaw-konto tokenem sesji
       ustawienia. Hub ustawia, kończy wszystkie sesje i znaczniki osoby, daje znacznik tego urządzenia i pełną sesję
       (albo brak_dostepu, gdy rola nie otwiera tej aplikacji — wtedy błąd 403 z tekstem huba). */
    h.ustawienieKonta = () => (ustawienie ? { pracownik: ustawienie.pracownik, doUstawienia: ustawienie.doUstawienia.slice() } : null);
    h.ustawKonto = async dane => {
      if (!ustawienie) { const e = new Error('Zaloguj się ponownie'); e.kod = 401; throw e; }
      const u = ustawienie;
      const r = await api('POST', '/api/v1/ustaw-konto', { haslo: String((dane && dane.haslo) || ''), offline: offlineMozliwy() },
                          { bezSesji: true, naglowki: { Authorization: 'Bearer ' + u.token } });
      ustawienie = null;
      if (r.znacznik) przepiszZnacznik(r, [u.ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
      if (r.token) await zapamietajOffline(r, [u.ident, r.pracownik && r.pracownik.nazwa, r.pracownik && r.pracownik.id]);
      if (!r.token) {
        const e = new Error(r.brak_dostepu || 'Brak dostępu do tej aplikacji'); e.kod = 403; e.ustawione = true;
        // Akt. 3 (18.12): hub wskazał wejście GK Produkcja, które osobę wpuszcza (Prezes przez /lider/) — jak 403 „inne_wejscie” logowania.
        if (typeof r.wejscie === 'string') { e.powod = 'inne_wejscie'; e.wejscie = r.wejscie; }
        throw e;
      }
      return zakonczLogowanie(r);
    };
    h.anulujUstawienie = () => { ustawienie = null; };
    async function zakonczLogowanie(r) {
      // Osoba i token RAZEM, bez await pomiędzy: synchronizacja, która wpadła między nie (co 20 s, zmiana osoby bez
      // „Wyjdź”), wysyłała zapisy nowej osoby tokenem poprzedniej — hub przypisywał je nie temu człowiekowi.
      if (trybOffline) await zakonczOffline('zalogowany');   // D78: zwykła sesja zastępuje tryb bez sieci
      h.pracownik = r.pracownik;
      token = r.token;
      przerwijBiezacyStrumien();                         // zmiana osoby bez „Wyjdź”: strumień poprzedniej sesji
      await pamiec.zapisz('pracownik', h.pracownik);     // na dysk najpierw osoba, potem token (patrz start)
      await pamiec.zapisz('token', token);
      // Test nocny 20.12: logowanie na powloka.html przechodzi zaraz po 'sesja' na stronę modułu (lider/index.html), zanim minęło
      // 400 ms zapiszStanPozniej — strona modułu startowała ze STANEM I KURSOREM POPRZEDNIEJ OSOBY (inne role = inne obiekty;
      // Lider po Mistrzu na wspólnym telefonie nie widział swojego zadania cyklicznego) i nie wczytywała wszystkiego od nowa.
      // Kursor 0 na dysku do czasu zapisu pełnego stanu: przerwane wczytanie = pełne wczytanie na następnym starcie.
      await pamiec.zapisz('seq', 0);
      try {
        await wczytajKontrakt();
        await wczytajWszystko();                         // razem ze słownikami
        await zapiszStanTeraz();                         // przed 'sesja' (powłoka zaraz zmienia stronę)
      } finally {
        // Sesja jest, nawet gdy sieć mrugnęła w trakcie wczytywania: synchronizacja i strumień muszą ruszyć
        // (strumień dociągnie kontrakt i stan). Wcześniej aplikacja stała bez połączenia do przeładowania.
        emituj('sesja', { zalogowany: true, pracownik: h.pracownik });
        h.synchronizuj(1500); strumien();
        odnowPush();
        poprosOTrwalaPamiec();
      }
      return h.pracownik;
    }
    /* W5: 'sesja' po wylogowaniu ma powod (pole dodane): 'wyloguj' — człowiek wyszedł (powłoka wylogowuje wtedy pozostałe moduły),
       'inne_konto' — wylogowanie po odrzuceniu innej zmiany (nie rusza reszty). Argument tylko {powod: '…'} — klik przycisku
       podpiętego wprost (zdarzenie DOM) daje zwykłe 'wyloguj'. h.poWylogowaniu() — obietnica wypisania push i wylogowania w hubie
       w tle (powłoka i haczyk powłoki czekają na nią przed przejściem strony, bo przejście przerwałoby te zapytania). */
    let wylogowanieWTle = Promise.resolve();
    h.poWylogowaniu = () => wylogowanieWTle;
    h.wyloguj = async opcje => {
      const powod = opcje && typeof opcje.powod === 'string' ? opcje.powod : 'wyloguj';
      const stary = token;
      token = null;
      if (trybOffline) { trybOffline = null; sekretOffline = null; h.polaczenie.trybOffline = false; await pamiec.usun('sesja-offline'); }
      przerwijBiezacyStrumien();
      await pamiec.usun('token');
      // Kolejka ZOSTAJE: zapisy tej osoby poczekają, aż zaloguje się ponownie.
      emituj('sesja', { zalogowany: false, pracownik: h.pracownik, powod });
      // Podglądy zdjęć tej osoby (adresy blob:) zwalniamy — następna osoba ma swoje ekrany, a pamięć strony nie rośnie.
      for (const u of adresyLokalne.values()) { try { URL.revokeObjectURL(u); } catch (e) { /* stara przeglądarka */ } }
      adresyLokalne.clear();
      // Wylogowanie w hubie w tle, bez czekania: przy hubie, który nie odpowiada (wifi jest, huba nie ma),
      // „Wyjdź” wisiało do limitu TCP, a następna osoba nie mogła się zalogować.
      if (!stary) return;
      const naglowki = { Authorization: 'Bearer ' + stary, 'X-Hala-Urzadzenie': urzadzenie(), 'Content-Type': 'application/json' };
      // Najpierw wypisanie telefonu z powiadomień push TEJ osoby (wspólny telefon: następna osoba nie może
      // dostawać cudzych awarii), dopiero potem koniec sesji — po nim stary token już nic nie może. Gdy hub telefonu
      // nie wypisał (brak sieci, hub nie odpowiada), wypisujemy go u serwera push przeglądarki — wcześniej przy
      // wylogowaniu bez sieci telefon dalej dostawał awarie osoby, która wyszła. Następne logowanie zapisze go od nowa
      // (odnowPush — zgoda już jest), a hub sam usunie martwy adres po odpowiedzi 410.
      const wypiszPush = async () => {
        const sub = await subskrypcjaPush();
        if (!sub) return;
        try {
          if (!navigator.onLine) throw new Error('bez sieci');
          const r = await fetch(hub + '/api/v1/push/wypisz', { method: 'POST', cache: 'no-store', headers: naglowki,
                                                               body: JSON.stringify({ endpoint: sub.endpoint }) });
          if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status));
        } catch (e) {
          try { await sub.unsubscribe(); } catch (e2) { /* i tak próbowaliśmy */ }
        }
      };
      wylogowanieWTle = wypiszPush()
        .catch(() => {})
        .then(() => (navigator.onLine ? fetch(hub + '/api/v1/wyloguj', { method: 'POST', cache: 'no-store', body: '{}', headers: naglowki }) : null))
        .catch(() => {})
        .then(() => {});
    };

    // --- powiadomienia push przy zamkniętej aplikacji (O4 → D28)
    /* Telefon zapisuje się u serwera push swojej przeglądarki (klucz VAPID huba), a adres subskrypcji oddaje
       hubowi. Hub po awarii / zleceniu wysyła pusty push, a service worker aplikacji (wspolne/hala-push-sw.js)
       dociąga treść. Działa tylko pod HTTPS (albo localhost); na iPhonie — z aplikacją dodaną do ekranu
       początkowego (iOS 16.4+). */
    const pushMozliwy = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      && typeof global.PushManager !== 'undefined' && typeof global.Notification !== 'undefined';
    async function subskrypcjaPush() {
      if (!pushMozliwy()) return null;
      const rej = await navigator.serviceWorker.getRegistration();
      return rej ? rej.pushManager.getSubscription() : null;
    }
    const zB64u = t => { const b = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - t.length % 4) % 4));
      return Uint8Array.from(b, c => c.charCodeAt(0)); };
    /* E2 (1.50.0, „push po osobie”): `front` = grupa wejścia (GK Produkcja) — hub może przysłać tu powiadomienie innego wejścia
       tej grupy (kotwica z przedrostkiem modułu, np. #ur/awaria/…; hala-push-sw.js otwiera z niej to, co ta ikona umie pokazać),
       gdy osoba nie ma powiadomień w tamtej ikonie. Bez kontraktu (pierwsze uruchomienie bez sieci) pola nie ma = jak dotąd. */
    const cialoPush = sub => {
      const grupa = ((h.kontrakt && h.kontrakt.aplikacje && h.kontrakt.aplikacje[o.aplikacja]) || {}).grupa;
      return Object.assign({ subskrypcja: sub.toJSON() }, grupa ? { front: grupa } : {});
    };

    // Worker pyta hub o treść powiadomienia sam — musi znać jego adres (hub bywa pod innym adresem niż aplikacja):
    // podajHubWorkerowi (wyżej, przy adresie huba) po włączeniu, po logowaniu i po zmianie adresu.

    h.push = {
      /* 'niedostepne' (przeglądarka/HTTP) | 'zablokowane' (odmowa w ustawieniach) | 'wlaczone' | 'wylaczone' */
      async stan() {
        if (!pushMozliwy() || !global.isSecureContext) return 'niedostepne';
        if (Notification.permission === 'denied') return 'zablokowane';
        return (await subskrypcjaPush()) && (await pamiec.czytaj('push')) ? 'wlaczone' : 'wylaczone';
      },
      async wlacz() {
        if (!pushMozliwy() || !global.isSecureContext) throw new Error('Ta przeglądarka nie obsługuje powiadomień przy zamkniętej aplikacji (potrzebne https, a na iPhonie aplikacja na ekranie początkowym).');
        if (await Notification.requestPermission() !== 'granted') throw new Error('Powiadomienia są zablokowane — zezwól na nie w ustawieniach przeglądarki dla tej strony.');
        const rej = await navigator.serviceWorker.ready;
        const { klucz } = await api('GET', '/api/v1/push/klucz');
        let sub = await rej.pushManager.getSubscription();
        if (!sub) sub = await rej.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: zB64u(klucz) });
        await api('POST', '/api/v1/push/zapisz', cialoPush(sub));
        podajHubWorkerowi(rej);
        await pamiec.zapisz('push', true);
        await pamiec.zapisz('push-klucz', klucz);
      },
      async wylacz() {
        const sub = await subskrypcjaPush();
        if (sub) {
          try { await api('POST', '/api/v1/push/wypisz', { endpoint: sub.endpoint }); } catch (e) { /* bez sieci — hub wypisze po 410 */ }
          await sub.unsubscribe();
        }
        await pamiec.zapisz('push', false);
      },
    };
    // Po zalogowaniu na telefonie z włączonymi powiadomieniami: przypisz subskrypcję do NOWEJ osoby.
    /* Etap 2: hub przywrócony z kopii ma NOWY klucz VAPID (kopia poza komputerem jest bez sekretów), a subskrypcja
       zrobiona pod starym kluczem jest martwa — telefon przestałby dostawać powiadomienia po cichu. Zgoda już jest,
       więc zapisujemy telefon pod nowym kluczem bez pytania człowieka. */
    const doB64u = bufor => btoa(String.fromCharCode.apply(null, new Uint8Array(bufor)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    async function odnowPush() {
      try {
        if (!(await pamiec.czytaj('push')) || !pushMozliwy() || Notification.permission !== 'granted') return;
        let sub = await subskrypcjaPush();
        const { klucz } = await api('GET', '/api/v1/push/klucz');
        const kluczSub = sub && sub.options && sub.options.applicationServerKey ? doB64u(sub.options.applicationServerKey)
          : await pamiec.czytaj('push-klucz');
        if (sub && kluczSub && kluczSub !== klucz) { try { await sub.unsubscribe(); } catch (e) { /* i tak zrobimy nową */ } sub = null; }
        const rej = await navigator.serviceWorker.ready;
        if (!sub) sub = await rej.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: zB64u(klucz) });
        await api('POST', '/api/v1/push/zapisz', cialoPush(sub));
        await pamiec.zapisz('push-klucz', klucz);
        podajHubWorkerowi(rej);
      } catch (e) { /* spróbujemy przy następnym logowaniu */ }
    }

    // --- brudnopisy: ciągły auto-zapis formularzy, zanim staną się zdarzeniem
    const brudnopisyCzekajace = new Map();
    let brudnopisTimer = null;
    function zrzucBrudnopisy() {
      clearTimeout(brudnopisTimer);
      const wpisy = Array.from(brudnopisyCzekajace.entries()); brudnopisyCzekajace.clear();
      return Promise.all(wpisy.map(([k, v]) => (v === undefined ? pamiec.usun(k) : pamiec.zapisz(k, v))));
    }
    const kluczB = k => `brudnopis:${h.pracownik ? h.pracownik.id : '-'}:${k}`;
    /* D56 (właściciel 2026-10-13): maszyna albo stanowisko wybrane skanem QR nie przechodzą na następną sesję — po ponownym
       zalogowaniu człowiek może stać przy innej maszynie, a skan to dowód obecności TERAZ. Brudnopis pamięta znak sesji
       (skrót tokenu — nie sam token); przy odczycie z innej sesji pola miejsca znikają, reszta wpisanych danych zostaje. */
    const znakSesji = () => {
      const t = token || '';
      let x = 5381;
      for (let i = 0; i < t.length; i++) x = ((x * 33) ^ t.charCodeAt(i)) >>> 0;
      return t ? x.toString(36) : '-';
    };
    const POLA_MIEJSCA = ['maszyna', 'stanowisko', 'qr', 'czas_rozpoczecia'];
    const zeZnakiem = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.assign({}, v, { _sesja: znakSesji() }) : v);
    const bezObcegoMiejsca = (v, opcjeB) => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
      const w = Object.assign({}, v);
      if (w._sesja && w._sesja !== znakSesji()) for (const p of (opcjeB && opcjeB.miejsce) || POLA_MIEJSCA) delete w[p];
      delete w._sesja;
      return w;
    };
    h.brudnopis = {
      /* Pisanie odkładamy o 300 ms (każdy znak nie musi iść do IndexedDB). Ważne chwile — skan (dowód obecności
         z godziną), zdjęcie — { odrazu: true }: zapis teraz, obietnica kończy się po zatwierdzeniu w telefonie.
         Bez tego przeładowanie albo padnięty telefon tuż po skanie gubiły zeskanowane stanowisko. */
      zapisz(k, v, opcjeB) {
        brudnopisyCzekajace.set(kluczB(k), zeZnakiem(kopia(v))); clearTimeout(brudnopisTimer);
        if (opcjeB && opcjeB.odrazu) return zrzucBrudnopisy();
        brudnopisTimer = setTimeout(zrzucBrudnopisy, 300);
        return Promise.resolve();
      },
      /* opcjeB.miejsce — pola miejsca do wyczyszczenia, gdy brudnopis jest z innej sesji (domyślnie maszyna, stanowisko,
         qr, czas_rozpoczecia; KJ dodaje linię — u kontrolera to też wybór ze skanu). */
      async odczytaj(k, opcjeB) {
        const kk = kluczB(k);
        return bezObcegoMiejsca(brudnopisyCzekajace.has(kk) ? brudnopisyCzekajace.get(kk) : await pamiec.czytaj(kk), opcjeB);
      },
      usun(k) { brudnopisyCzekajace.set(kluczB(k), undefined); return zrzucBrudnopisy(); },
    };

    // --- czas
    /* D78: przesunięcie zegara względem huba pamiętamy w telefonie (pamiec 'zegar'): aplikacja otwarta bez sieci (rano,
       hub wyłączony) zna je dalej, a zapis dostaje `czas_pewny` — hub przyjmie wtedy jego czas także po przerwie dłuższej
       niż tydzień (UWAGA_PO_PRZERWIE), zamiast podmieniać go na czas odbioru. Zapamiętane starsze niż tydzień nie liczy
       się jako znane (zegar telefonu mógł się w tym czasie przestawić). */
    const ZEGAR_WAZNY_MS = 7 * 86400000;
    let zegarZnany = false, zegarZapisany = null;
    function ustawZegar(p) {
      if (typeof p !== 'number' || !isFinite(p)) return;
      przesuniecieZegara = p; zegarZnany = true;
      const t = Date.now();
      if (db && (!zegarZapisany || Math.abs(zegarZapisany.p - p) > 1000 || t - zegarZapisany.kiedy > 600000)) {
        zegarZapisany = { p, kiedy: t };
        pamiec.zapisz('zegar', zegarZapisany).catch(() => {});
      }
    }
    h.teraz = () => Date.now() + przesuniecieZegara;
    h.zegarZnany = () => zegarZnany;
    // D104: osoba tylko z działu z własnymi zmianami (Magazyn) widzi „swoją” zmianę; reszta — zmianę zakładu jak dotąd.
    h.zmianaTeraz = () => {
      const dz = dzialZmianOsoby(h.pracownik, h.slowniki, (h.kontrakt && h.kontrakt.stale && h.kontrakt.stale.dzialy) || []);
      return (dz && zmianaDzialu(h.teraz(), h.slowniki, dz)) || zmianaDla(h.teraz(), h.slowniki.zmiany, h.slowniki.plan_zmian);
    };
    h.ustawienie = (klucz, domyslna) => {
      const w = (h.slowniki.ustawienia || {})[klucz];
      return w && w.wartosc !== undefined ? w.wartosc : domyslna;
    };

    // --- start
    h.start = async () => {
      db = await otworzBaze('hala-' + nazwaPamieci);
      poprosOTrwalaPamiec();
      hub = await ustalHub();
      token = (await pamiec.czytaj('token')) || null;
      h.pracownik = (await pamiec.czytaj('pracownik')) || null;
      if (token && !h.pracownik) token = null;     // karta zamknięta między zapisem tokenu a pracownika
      h.kontrakt = (await pamiec.czytaj('kontrakt')) || null;
      h.slowniki = (await pamiec.czytaj('slowniki')) || {};
      h.pracownicy = (await pamiec.czytaj('pracownicy')) || [];
      // D78: tryb bez sieci przeżywa przeładowanie (aktualizacja, telefon zamknął kartę) — w granicach 16 h od hasła.
      const so = token ? null : await pamiec.czytaj('sesja-offline');
      if (so && h.pracownik && h.pracownik.id === so.id && Date.parse(so.do) > Date.now()) {
        trybOffline = so; h.polaczenie.trybOffline = true;
      } else if (so) await pamiec.usun('sesja-offline');
      seq = (await pamiec.czytaj('seq')) || 0;
      epoka = (await pamiec.czytaj('epoka')) || null;
      const zegar = await pamiec.czytaj('zegar');
      if (zegar && typeof zegar.p === 'number' && Date.now() - zegar.kiedy < ZEGAR_WAZNY_MS && Date.now() >= zegar.kiedy) {
        przesuniecieZegara = zegar.p; zegarZnany = true; zegarZapisany = zegar;
      }
      for (const s of (await pamiec.czytaj('stan')) || []) stanSerwera.set(s.typ + '|' + s.id, s);
      // Wysłane zdjęcia są już w hubie — telefon trzyma je tydzień (podgląd bez sieci), potem zwalnia miejsce.
      const tydzien = Date.now() - 7 * 86400000;
      dzialanie(db, 'pliki', 'readwrite', s => {
        s.openCursor().onsuccess = ev => {
          const k = ev.target.result;
          if (!k) return;
          if (k.value.wyslany && (k.value.wyslanyKiedy || 0) < tydzien) k.delete();
          k.continue();
        };
      }).catch(() => {});
      await odswiezKolejke();
      global.addEventListener('online', () => { h.polaczenie.online = true; emituj('polaczenie', Object.assign({}, h.polaczenie)); h.synchronizuj(); });
      global.addEventListener('offline', () => {
        h.polaczenie.online = false; emituj('polaczenie', Object.assign({}, h.polaczenie));
        if (przerwijStrumien) przerwijStrumien.abort();   // martwy strumień — po powrocie sieci połączy się od nowa
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') zrzucBrudnopisy(); else h.synchronizuj();
      });
      global.addEventListener('pagehide', zrzucBrudnopisy);
      // D78: worker wysłał kolejkę sam (Background Sync) — ekran liczy ją od nowa, zamiast pokazywać „czeka: N”.
      try {
        if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.addEventListener)
          navigator.serviceWorker.addEventListener('message', ev => {
            if (ev && ev.data && ev.data.typ === 'hala-kolejka' && ev.data.aplikacja === nazwaPamieci) odswiezKolejke().catch(() => {});
          });
      } catch (e) { /* bez workera */ }
      setInterval(() => h.synchronizuj(), 20000);
      if (trybOffline) setTimeout(() => h.synchronizuj(), 0);
      if (token) {
        // Bez sieci startujemy z pamięci telefonu; odświeżenie przyjdzie samo.
        // Inna epoka niż zapamiętana (baza przywrócona, gdy telefon/monitor był wyłączony) — wszystko od nowa od razu.
        Promise.all([wczytajKontrakt(), wczytajSlowniki()])
          .then(([, sl]) => (seq && !innaEpoka(sl.epoka) ? null : wczytajWszystko()))
          .catch(() => {})
          .finally(() => { if (token) { h.synchronizuj(); strumien(); } });
      }
      // E2: koniec startu (osoba z pamięci telefonu jest już znana) — HalaKonto sprawdza wtedy wejście (wejscieOsoby). Aplikacje
      // tego zdarzenia nie słuchają; logowanie i wylogowanie dalej ogłasza 'sesja'.
      h.wystartowal = true;                              // konto.js (zalogujWRamce): start skończony, można logować
      emituj('start', { zalogowany: h.zalogowany() });
      return h;
    };

    h._wewn = { api, get hub() { return hub; } };   // dla narzędzi i testów
    haczykPowloki(h, o, nazwaPamieci, ls);
    Hala.ostatnia = h;
    if (wPowloce()) {
      pilnujLinkowModulow(o.aplikacja);
      try { global.parent.GKPowloka.zglosModul(o.aplikacja, h, global); } catch (e) { console.error(e); }
    }
    return h;
  }

  /* W5: strona wejścia otwarta sama (na wierzchu, nie w ramce) — po starcie i każdej zmianie sesji decyduje, czy zostać w trybie
     bezpośrednim, czy przejść do powłoki (decyzjaSesjiPowloki). Nie działa: w ramce, z ?sam=1 (testy, awaryjnie), gdy powłoka
     wyłączona (GK_POWLOKA_WLACZONA === false — plan B) albo strażnika na stronie nie ma (zmienna nieustawiona: stara kopia strony,
     strony testów — bez strażnika powloka.html może nie istnieć), dla narzędzi z własną pamięcią (podgląd zdarzeń), poza katalogiem modułu
     i na samej powloka.html (zapas workera bez sieci podaje tam index.html — przejście nic by nie dało). Drugi skok w 3 s — nie
     (ten sam klucz sessionStorage co strażnik: bez pętli, gdy powłoki nie ma w pamięci telefonu). */
  function haczykPowloki(h, o, nazwaPamieci, ls) {
    try {
      if (typeof global.location === 'undefined' || !global.location || typeof global.location.replace !== 'function') return;
      if (wPowloce() || global.top !== global.self || parametrSam() || global.GK_POWLOKA_WLACZONA !== true) return;
      if (nazwaPamieci !== o.aplikacja || !MODULY_POWLOKI.includes(o.aplikacja)) return;
      if (modulZeSciezki(global.location.pathname) !== o.aplikacja || /powloka\.html$/.test(global.location.pathname)) return;
    } catch (e) { return; }
    const reaguj = s => {
      const d = decyzjaSesjiPowloki(s, h.pracownik, o.aplikacja, h.kontrakt, global.location.hash || '');
      try {
        if (ls && d.klucz === null) ls.removeItem('hala.' + o.aplikacja + '.powloka');
        else if (ls && typeof d.klucz === 'string') ls.setItem('hala.' + o.aplikacja + '.powloka', d.klucz);
      } catch (e) { /* pełna albo zablokowana pamięć — zostaje tryb jak był */ }
      if (!d.przejdz) return;
      try {
        const ss = global.sessionStorage;
        const ostatni = Number(ss.getItem('hala.' + o.aplikacja + '.powloka-skok')) || 0;
        if (Math.abs(Date.now() - ostatni) < SKOK_POWLOKI_MS) return;
        ss.setItem('hala.' + o.aplikacja + '.powloka-skok', String(Date.now()));
      } catch (e) { /* bez sessionStorage — przejście i tak (strażnik ma własną ochronę) */ }
      const adres = d.przejdz;
      // Po wylogowaniu najpierw wypisanie push i koniec sesji w hubie (najwyżej 4 s) — przejście strony przerwałoby te zapytania.
      setTimeout(() => {
        Promise.race([Promise.resolve(h.poWylogowaniu && !(s && s.zalogowany) ? h.poWylogowaniu() : null),
                      new Promise(ok => setTimeout(ok, 4000))])
          .then(() => { global.location.replace(adres); });
      }, 0);
    };
    h.na('start', reaguj);
    h.na('sesja', reaguj);
  }

  /* Globalny handler błędów (etap 3). Bez niego wyjątek w starcie aplikacji (IndexedDB zablokowana, błąd w ekranie) kończył się
     białym ekranem bez słowa, a „NIE ZAPISANO” z hala.zapisz ginęło jako nieobsłużone odrzucenie obietnicy. Czerwony pasek
     u góry strony mówi po polsku, co się stało (dotknięcie go zamyka); sieciowe błędy fetch i przerwane strumienie pomija —
     to codzienność hali, mówi o nich pasek połączenia. Instalowany raz na stronę, z `utworz`. Czysta część: opisBledu. */
  const BLAD_POMIJANY = /failed to fetch|networkerror|load failed|network request failed|resizeobserver|script error|abort|nie odpowiedział/i;
  function opisBledu(e) {
    if (e && e.nieZapisano) return { tekst: e.message, alarm: true };
    const nazwa = e && e.name ? String(e.name) : '', tekst = e && e.message ? String(e.message) : String(e || '');
    if (!tekst || nazwa === 'AbortError' || (e && e.limitCzasu) || BLAD_POMIJANY.test(tekst)) return null;
    if (nazwa === 'QuotaExceededError') return { tekst: NIE_ZAPISANO, alarm: true };
    // Treść techniczna (po angielsku, z nazwami pól) nic nie mówi człowiekowi z hali — idzie do konsoli (`techniczny`), a na
    // ekranie jest instrukcja: co zrobić, gdy ekran nie reaguje.
    return { tekst: 'Ta czynność się nie udała. Spróbuj jeszcze raz. Jeśli ekran nie reaguje, zamknij aplikację i otwórz ją ponownie.', alarm: false, techniczny: tekst.slice(0, 160) };
  }
  function pilnujBledow(opcje) {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !window.addEventListener || !document.createElement) return null;
    if (window.__halaPilnujBledow) return window.__halaPilnujBledow;
    const o = Object.assign({ czasMs: 12000 }, opcje || {});
    let el = null, zegar = null, ostatni = '', ostatniCzas = 0;
    function pokaz(opis) {
      const teraz = Date.now();
      if (opis.tekst === ostatni && teraz - ostatniCzas < 10000) return;      // ten sam komunikat nie migocze
      ostatni = opis.tekst; ostatniCzas = teraz;
      if (!el) {
        el = document.createElement('div');
        el.setAttribute('role', 'alert');
        el.addEventListener('click', () => { el.hidden = true; });
        (document.body || document.documentElement).appendChild(el);
      }
      el.className = 'hala-blad-globalny' + (opis.alarm ? ' alarm' : '');
      el.textContent = opis.tekst;
      el.hidden = false;
      clearTimeout(zegar);
      zegar = setTimeout(() => { el.hidden = true; }, opis.alarm ? 2 * o.czasMs : o.czasMs);
    }
    const obsluz = e => {
      const opis = opisBledu(e);
      if (opis) { if (opis.techniczny && typeof console !== 'undefined') console.error('[GK] błąd w aplikacji:', opis.techniczny, e); pokaz(opis); }
      return opis;
    };
    window.addEventListener('error', ev => { if (ev && (ev.error || ev.message)) obsluz(ev.error || { message: ev.message }); });
    window.addEventListener('unhandledrejection', ev => { if (ev) obsluz(ev.reason); });
    window.__halaPilnujBledow = { obsluz, pokaz };
    return window.__halaPilnujBledow;
  }

  /* 1.47.0 (właściciel 2026-12-15): zwykłe zadanie z odległym terminem — „Przypominaj codziennie do terminu” (przypomina serwer:
     hala.py → przypomnij_codziennie) i „Codzienna notatka z postępu”. Stan do karty: null, gdy zadanie nie ma żadnej z opcji (stare
     zadania i starszy hub — jak dotąd). postepDzis — czy dziś (dzień zakładu) jest wpis postępu z notatką albo zdjęciem; skan maszyny
     i krok pozycji się nie liczą. Bliźniak: hala_zlecenia.postep_dnia, STATUSY_CODZIENNE. */
  function codzienneZadanie(z, teraz) {
    const d = (z && z.dane) || {};
    if (d.przypominaj_codziennie !== true && d.codzienny_postep !== true) return null;
    const dzien = dzienZakladu(teraz);
    const dzis = d.codzienny_postep !== true ? [] : [].concat(d.postep || []).filter(w => w && typeof w === 'object' && !w.pozycja
      && (String(w.uwagi || '').trim() || (Array.isArray(w.zdjecia) && w.zdjecia.length > 0))
      && !isNaN(Date.parse(w.czas)) && dzienZakladu(Date.parse(w.czas)) === dzien);
    const ost = dzis[dzis.length - 1];
    return { przypomina: d.przypominaj_codziennie === true, postep: d.codzienny_postep === true,
             otwarte: z.status === 'nowe' || z.status === 'przyjete', postepDzis: dzis.length > 0, ileDzis: dzis.length,
             ostatniDzis: ost ? { autor: ost.autor || null, czas: ost.czas } : null };
  }
  /* Plakietki karty (Panel i aplikacje działów — te same słowa i kolory). Brak postępu dziś to „uwaga” (żółta), nigdy „alarm”:
     tylko informacja dla zlecającego, zadanie nie jest przez to spóźnione ani niezaliczone. Po oddaniu (Do odbioru) — bez plakietek. */
  function plakietkiCodzienne(c) {
    if (!c || !c.otwarte) return [];
    const p = [];
    if (c.przypomina) p.push({ klasa: 'neutral', ikona: 'dzwonek', tekst: 'Przypomina codziennie',
                               title: 'Serwer przypomina wykonawcy w dni robocze o starcie zmiany, aż do terminu' });
    if (c.postep) p.push(c.postepDzis
      ? { klasa: 'ok', ikona: 'notatka', tekst: 'Postęp dziś: jest', title: 'Dziś jest już wpis postępu — widać go w historii zadania' }
      : { klasa: 'uwaga', ikona: 'notatka', tekst: 'Postęp dziś: brak', title: 'Tylko informacja — zadanie nie jest przez to spóźnione' });
    return p;
  }

  const Hala = {
    WERSJA: WERSJA_KLIENTA, utworz, uuid, zastosuj, brakWymagan, zmianaDla, zmianyDzialu, zmianaDzialu, dzialZmianOsoby, planBezGodzin, DZIALY_Z_WLASNYMI_ZMIANAMI, przesuniecieZakladu, lokalny, zLokalnego,
    szablonDla, pozycjeZSzablonu, kolorChecklisty, checklistaZmiany, wykonawcyListy, pozycjeWystapienia, maszynyPozycji, skanyPozycji, postepPozycji, odbiorPozycji, mozeOdbieracPozycje, STATUSY_ODBIORU_POZYCJI, koniecOdbioru, koniecZwrotu, karencjaOdbioru, minutyPytaniaZamkniecia, pozycjeBezWykonania, oknoZamknieciaZmiany, przestojMs, czasNaprawyMs, czasReakcjiMs, formatCzasu, formatLicznika,
    odczytajKod, kodZeSkanu, zmniejszZdjecie, ocenaZdjecia, PROGI_ZDJECIA, TEKST_ZDJECIE_NIC_NIE_WIDAC, KOD_ZDJECIE_NIC_NIE_WIDAC, pasekPolaczenia, sciezkaUstawien, ustawieniaPodWiecej, czekaNaWyslanie, nieWyslane, ZAPIS_NIE_WSZEDL, pusteNieWyslane, zdjeciaCzekaja, zdjeciaNieWyslane, wystapieniaStale, zmianyPlanowe, zmianyDnia, planDnia, dzienHarmonogramu, swietaPL, celeStalego, opisTerminu, jestKonflikt, UWAGA_CZASU, UWAGA_PO_PRZERWIE,
    RODZAJE_URLOPU, nazwaRodzajuUrlopu,
    kpiAwarii, OPIS_MTBF, przestojWOknieMs, alertAktywny, loginZNazwy, moznaAnulowacZlecenie, moznaAnulowacAwarie, skrotyDoPanelu, modulyOsoby, wejscieOsoby, wPowloce, trybBezposredni, modulZeSciezki, decyzjaSesjiPowloki, otworzModul, ostatnia: null, wierszeMoichZgloszen, mozeCofnac, skrotOsoby, otwartaAwariaMaszyny, podpowiedzODuplikacie, mozeDopisacDoAwarii, dzialyOsoby, nazwaRoliMenu, NAJWYZSZA_ROLA, mozeOdebracZlecenie, jestPrezesem, zlecilPrezes, mozeUrlopOsoby, naUrlopie, wskaznikiOkresu, terminowoscZlecenia, ktoPracowal, dzienZakladu, mozeUrlopyZespolu, urlopyLista, osobyDoUrlopow, urlopZFormularza,
    dzialyKierownika, czesciRozdzialu, postepRozdzialu, mozeRozdzielic, doKierownika, widziRozdzial, szczegolyRozdzialu,
    mozePrzekazac, liczWeryfikator, poprosOTrwalaPamiec, limitZapytania, limitPliku, pilnujBledow, opisBledu, NIE_ZAPISANO,
    codzienneZadanie, plakietkiCodzienne, dataGodzina, dataDnia, zegarWidoku: () => Date.now(), bladWzPozycji, bladWzZadania, TEKST_BRAK_WZ_ZADANIA, numerWz, MAKS_PLIKU_B, TEKST_ZA_DUZY_PLIK, jestObrazem,
    KOD_INNEJ_ZMIANY, TEKST_INNEJ_ZMIANY, KOD_POZA_ZMIANA_MAGAZYNU,
    podgladPrezesa, WEJSCIA_PODGLADU_PREZESA, KOD_PODGLADU_PREZESA, TEKST_PODGLADU_PREZESA,
    POWODY_NIE_MOGE, KOD_POWODU_NIE_MOGE, PODPOWIEDZ_NIE_MOGE, bladPowoduNieMoge, nazwaPowoduNieMoge,
  };
  global.Hala = Hala;
  if (typeof module !== 'undefined' && module.exports) module.exports = Hala;
})(typeof window !== 'undefined' ? window : globalThis);
